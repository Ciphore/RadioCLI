import {componentLabel, detectPackageManager, manualInstallGuidance, packageCommandInvocation, packageInstallCommand, packageInstallPrerequisites, packageManagerElevation, packageManagerNeedsRoot, packageManagerNotes, packageManagerProgram, packageManagers, platformLabel, type SetupCommand, type SetupComponent, type SetupPackageManager} from './platform/packages.js';
export type {SetupComponent};
import {spawn, type SpawnOptions} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import type {Readable, Writable} from 'node:stream';
import {clearCommandCache, commandExists, resolveCommand} from './platform/executables.js';
import {detectPlaybackBackends, playbackBackendStatusLines} from './player/backend-install.js';
import {configureMcpIntegrations} from './agent/mcp-install.js';
import {defaultLibraryPath, JsonLibraryStore} from './storage/store.js';
import {defaultAgentControlSettings} from './types.js';
import {resolveTerminalCapabilities} from './platform/terminal.js';
import {isAirPlayPlatformSupported} from './player/airplay-policy.js';
import {probeAirPlayReadiness, type AirPlayReadiness} from './player/airplay-readiness.js';
import {airPlaySetupVerification, hasSystemdSystemManager, linuxAirPlaySetupPlan} from './player/airplay-setup.js';
import {readSettingsWithoutMigration} from './storage/read-settings.js';
import {identifyPlatform, readLinuxOsRelease, type PlatformProfile} from './platform/runtime.js';
import {verifyLocalPlayback} from './setup-playback.js';

export type SetupPlan = {
  platform: NodeJS.Platform;
  platformLabel: string;
  packageManager: SetupPackageManager | null;
  installed: Record<SetupComponent, boolean>;
  selected: SetupComponent[];
  commands: SetupCommand[];
};

type SetupOptions = {
  platform?: NodeJS.Platform;
  osRelease?: string;
  env?: NodeJS.ProcessEnv;
  args?: string[];
  input?: Readable;
  output?: Writable;
  hasCommand?: (command: string) => boolean;
  runCommand?: (command: SetupCommand, output: Writable) => Promise<void>;
  getUid?: () => number | undefined;
  libraryPath?: string;
  isSystemd?: () => boolean;
  probeAirPlay?: (loadSender: boolean) => Promise<AirPlayReadiness>;
  saveLinuxAirPlayEnabled?: (enabled: boolean) => void;
  prompt?: (question: string, defaultValue: boolean) => Promise<boolean>;
  verifyPlayback?: typeof verifyLocalPlayback;
};

type ParsedSetupArgs = {
  all: boolean;
  dryRun: boolean;
  yes: boolean;
  only: SetupComponent[] | null;
  packageManager: SetupPackageManager | null;
  mcp: boolean | null;
  agentUi: boolean | null;
  airplay: boolean | null;
};

const components: SetupComponent[] = ['mpv', 'ffmpeg', 'vlc'];

export async function runSetup(options: SetupOptions = {}): Promise<void> {
  const platform = options.platform ?? process.platform;
  const osRelease = options.osRelease ?? readLinuxOsRelease(platform);
  const env = options.env ?? process.env;
  const host = identifyPlatform({platform, osRelease, env});
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const hasCommand = options.hasCommand ?? commandExists;
  const parsed = parseSetupArgs(options.args ?? []);
  const linuxAirPlayEligible = platform === 'linux' && isAirPlayPlatformSupported(platform, env, host.release);
  if (parsed.airplay !== null && !linuxAirPlayEligible) throw new Error('--airplay and --no-airplay configure experimental native Linux AirPlay only. macOS keeps its existing AirPlay setup; this environment has no Linux opt-in.');
  const prompt = options.prompt ?? ((question: string, defaultValue: boolean) => promptYesNo(input, output, question, defaultValue));
  const libraryPath = () => options.libraryPath ?? defaultLibraryPath({platform, env, home: env.HOME ?? env.USERPROFILE});
  const probe = options.probeAirPlay ?? ((loadSender: boolean) => probeAirPlayReadiness({platform, env, release: host.release, hasCommand, ...(loadSender ? {} : {sender: async () => ({loaded: false, message: 'Not probed before approval.'})})}));
  if (parsed.packageManager) validateNativePackageManager(parsed.packageManager, host);
  const installed = detectInstalledComponents(hasCommand);
  const packageManager = parsed.packageManager ?? detectPackageManager(platform, osRelease, hasCommand, env);

  writeHeader(output);
  output.write(`System  ${platformLabel(platform, osRelease, env)} ${separator(output)} Node ${process.version}\n`);
  output.write(`Manager ${packageManager ?? 'not detected'}\n\n`);

  let selected = parsed.only ?? defaultComponents(platform, parsed.all);
  // A standalone macOS mpv bundle is sufficient to start listening.
  if (!packageManager && platform === 'darwin' && installed.mpv && !installed.ffmpeg && !parsed.only && !parsed.all) {
    selected = ['mpv'];
    output.write('Optional FFmpeg / ffplay skipped. Install FFmpeg for AirPlay or fallback playback.\n');
  }
  if (!packageManager && selected.some(component => !installed[component])) {
    // Say so before any question: answering yes below cannot install anything.
    output.write(`Setup installs players through a package manager, and none was found, so it cannot install ${selected.filter(component => !installed[component]).map(componentLabel).join(' or ')} here.\n\n`);
  } else if (packageManager && !parsed.yes && !parsed.only && !parsed.all && isInteractive(input, output)) {
    selected = await promptForComponents({platform, installed, output, prompt});
  }
  let airplay = parsed.airplay;
  if (linuxAirPlayEligible && airplay === null && !parsed.yes && !parsed.only && isInteractive(input, output)) {
    const enabled = readSettingsWithoutMigration(libraryPath())?.linuxAirPlayEnabled === true;
    const choice = await prompt('  AirPlay — experimental (FFmpeg, shared Avahi network discovery)', enabled);
    // Declining the default on a new install leaves the library untouched.
    if (choice || enabled) airplay = choice;
  }
  let mcp = parsed.mcp;
  if (mcp === null && !parsed.yes && isInteractive(input, output)) {
    // Declining an opt-in must leave existing client registrations untouched.
    const enable = await prompt('  Agent control via MCP (adds RadioCLI to detected Codex, Claude Code, Cursor, Gemini CLI, OpenCode, and Copilot configs)', false);
    if (enable) mcp = true;
  }
  let agentUi = parsed.agentUi;
  if (mcp === true && agentUi === null && !parsed.yes && isInteractive(input, output)) {
    const note = platform === 'darwin'
      ? ' (macOS will ask the agent app to control Terminal on first use)'
      : ' (opens a separate terminal window)';
    agentUi = await prompt(`  Open the RadioCLI TUI for agent playback${note}`, true);
  }

  const isRoot = (options.getUid ?? process.getuid)?.() === 0;
  const elevation = packageManagerElevation(hasCommand, isRoot);
  const plan = createSetupPlan({platform, osRelease, env, packageManager, installed, selected, elevation});
  const airPlayPlan = airplay === true ? linuxAirPlaySetupPlan({manager: packageManager, elevation, hasCommand,
    systemd: (options.isSystemd ?? hasSystemdSystemManager)(),
    serviceReady: parsed.dryRun ? false : (await probe(false).catch(() => null))?.discoveryService === 'ready', existingCommands: plan.commands}) : null;
  if (airPlayPlan) plan.commands.push(...airPlayPlan.commands);
  printPlan(plan, output);
  if (airplay !== null) output.write(`  Linux AirPlay: ${airplay ? 'enable for this library after accepted setup; verify sender and discovery' : 'disable for this library; keep installed packages and shared services'}\n`);
  for (const note of airPlayPlan?.notes ?? []) output.write(`  Note: ${note}\n`);
  if (packageManager && packageManagerNeedsRoot(packageManager) && !isRoot && !elevation) {
    output.write('  Note: Run package commands as root; sudo/doas unavailable.\n');
  }
  for (const note of packageManagerNotes(packageManager, host)) output.write(`  Note: ${note}\n`);

  const verify = async (checkSelected = true) => {
    let linuxAirPlayEnabled = airplay === true;
    if (platform === 'linux' && airplay === null) {
      try { linuxAirPlayEnabled = readSettingsWithoutMigration(libraryPath())?.linuxAirPlayEnabled === true; } catch { /* Unreadable consent stays disabled. */ }
    }
    const rehearsals = await printVerification(output, {platform, osRelease, env, release: host.release, hasCommand, getUid: options.getUid, linuxAirPlayEnabled, verifyPlayback: options.verifyPlayback});
    if (!checkSelected) return;
    const available = detectInstalledComponents(hasCommand);
    const unavailable = plan.selected.filter(component => !available[component]);
    if (unavailable.length) {
      throw new Error(`Setup could not find ${unavailable.map(componentLabel).join(', ')} after installation. Open a fresh terminal and run radiocli setup again. Run radiocli doctor for executable paths.`);
    }
    const failed = rehearsals.filter(item => item.status === 'failed' && plan.selected.includes(item.backend === 'ffplay' ? 'ffmpeg' : item.backend));
    if (failed.length) throw new Error(`Playback verification failed for ${failed.map(item => item.backend).join(', ')}. Run radiocli doctor --playback for details.`);
    if (rehearsals.some(item => item.status === 'passed')) output.write('\nRun radiocli to start listening.\n');
  };

  const missing = plan.selected.filter(component => !plan.installed[component]);

  if (missing.length === 0 && airplay === null) {
    output.write(plan.selected.length === 0 ? '\nNo components selected.\n' : '\nEverything selected is already installed.\n');
    await finishMcpSetup(mcp, agentUi, parsed.dryRun, output);
    if (!parsed.dryRun) await verify();
    return;
  }

  const finishWithout = async (error: Error, afterVerification?: () => void): Promise<never> => {
    await finishMcpSetup(mcp, agentUi, false, output);
    await verify(false);
    afterVerification?.();
    throw error;
  };

  if (!plan.packageManager && missing.length > 0) {
    const guidance = (): void => {
      output.write(`\nNothing was installed: ${missing.map(componentLabel).join(' and ')} still missing.\nNo supported system package manager was found.\n`);
      for (const line of manualInstallGuidance(platform)) output.write(`  ${line}\n`);
    };
    if (parsed.dryRun) {
      guidance();
      output.write('\nDry run complete. Install the missing components manually; no system packages were changed.\n');
      await finishMcpSetup(mcp, agentUi, true, output);
      return;
    }
    // Keep the next step as the last thing on screen, below the verification.
    return finishWithout(new Error('No supported system package manager was found, so setup installed nothing. Install a player as described above, then run radiocli doctor.'), guidance);
  }

  if (parsed.dryRun) {
    output.write('\nDry run complete. No system packages were changed.\n');
    await finishMcpSetup(mcp, agentUi, true, output);
    return;
  }

  const manual = missing.filter(component => !plan.commands.some(command => command.component === component));
  if (manual.length) throw new Error(`No verified automatic installation command for ${manual.join(', ')} with ${plan.packageManager}. Install these components manually or select --only=mpv.`);
  if (plan.packageManager === 'termux-pkg' && isRoot) throw new Error('Run setup as the normal Termux app user. Termux pkg refuses root execution.');
  if ((plan.packageManager && packageManagerNeedsRoot(plan.packageManager) || airPlayPlan?.commands.length) && plan.commands.length > 0 && !isRoot && !elevation) {
    throw new Error('System package installation requires root, sudo, or doas. Review the dry-run plan and install prerequisites with your administrator.');
  }

  if (plan.commands.length > 0 && parsed.packageManager && !hasCommand(packageManagerProgram(parsed.packageManager))) {
    const program = packageManagerProgram(parsed.packageManager);
    throw new Error(`Requested package manager is not available: ${parsed.packageManager}${program !== parsed.packageManager ? ` (${program})` : ''}.`);
  }

  if (!parsed.yes && isInteractive(input, output)) {
    const confirmed = await prompt(airplay === null ? '\nInstall these components?' : '\nApply this setup plan and Linux AirPlay preference?', true);
    if (!confirmed) {
      output.write('Package installation skipped. No system packages were changed.\n');
      await finishMcpSetup(mcp, agentUi, false, output);
      await verify();
      return;
    }
  } else if (!parsed.yes) {
    throw new Error('Setup needs an interactive terminal. Use --yes to approve the displayed commands or --dry-run to inspect them.');
  }

  if (!options.runCommand && plan.commands.some(command => command.program === 'sudo')) {
    output.write('\nRadioCLI needs administrator approval for the system package manager.\n');
    await runVisibleCommand(resolveCommand('sudo') ?? 'sudo', ['-v']);
  }

  const execute = options.runCommand ?? ((command, destination) => runInstallCommand(command, destination, platform));
  if (plan.commands.length) output.write('\nInstalling\n');
  const failures: string[] = [];
  for (const command of plan.commands) {
    try { await execute(command, output); }
    catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (command.optional) output.write(`  Note: ${command.label} was not updated (${detail.split('\n')[0]}). Continuing.\n`);
      else failures.push(`${command.label}: ${detail}`);
    }
  }

  clearCommandCache();
  if (failures.length > 0) {
    output.write(`\n${failures.length} of ${plan.commands.filter(command => !command.optional).length} installation steps failed.\n`);
    if (airplay !== null) output.write('Linux AirPlay preference was not changed.\n');
    return finishWithout(new Error(failures.join('\n')));
  }
  if (airplay !== null) {
    if (options.saveLinuxAirPlayEnabled) options.saveLinuxAirPlayEnabled(airplay);
    else new JsonLibraryStore(libraryPath()).updateSettings({linuxAirPlayEnabled: airplay});
    output.write(`\nLinux AirPlay ${airplay ? 'enabled' : 'disabled'} for this library. Restart active RadioCLI sessions to apply this preference.\n`);
    if (airplay) {
      const readiness = await probe(true).catch((): AirPlayReadiness => ({eligible: true, discoveryExecutable: false, discoveryService: 'unverified', senderLoaded: false, ffmpeg: false, ready: false, message: 'Readiness could not be verified. Run radiocli doctor.'}));
      for (const line of airPlaySetupVerification(readiness)) output.write(`  ${line}\n`);
    }
  }
  await finishMcpSetup(mcp, agentUi, false, output);
  await verify();
  output.write('\nSetup complete.\n');
}

export function createSetupPlan({
  platform,
  osRelease = '',
  env = process.env,
  packageManager,
  installed,
  selected,
  elevation = 'sudo'
}: {
  platform: NodeJS.Platform;
  osRelease?: string;
  env?: NodeJS.ProcessEnv;
  packageManager: SetupPackageManager | null;
  installed: Record<SetupComponent, boolean>;
  selected: SetupComponent[];
  elevation?: 'sudo' | 'doas' | null;
}): SetupPlan {
  if (packageManager) validateNativePackageManager(packageManager, identifyPlatform({platform, osRelease, env}));
  const uniqueSelected = components.filter(component => selected.includes(component));
  const missing = uniqueSelected.filter(component => !installed[component]);
  const commands = packageManager ? missing.map(component => packageInstallCommand(packageManager, component, {elevation})).filter((command): command is SetupCommand => command !== null) : [];
  if (packageManager && commands.length > 0) commands.unshift(...packageInstallPrerequisites(packageManager, missing, {elevation: packageManagerNeedsRoot(packageManager) ? elevation : null}));

  return {
    platform,
    platformLabel: platformLabel(platform, osRelease, env),
    packageManager,
    installed,
    selected: uniqueSelected,
    commands
  };
}

function validateNativePackageManager(manager: SetupPackageManager, host: PlatformProfile): void {
  const required = host.id === 'termux' ? 'termux-pkg' : host.id === 'haiku' ? 'pkgman' : host.id === 'sunos' ? 'pkgin' : null;
  if ((required && manager !== required)
    || (manager === 'termux-pkg' && host.id !== 'termux')
    || (manager === 'pkgman' && host.id !== 'haiku')
    || (manager === 'pkg' && host.id !== 'freebsd')
    || (manager === 'port' && host.id !== 'darwin')
    || ['aix', 'android', 'unknown'].includes(host.id)) {
    throw new Error(`No verified ${manager} playback package recipe for ${host.id}.${required ? ` Use --package-manager=${required}.` : ' Install a native player manually and run radiocli doctor.'}`);
  }
}

export function parseSetupArgs(args: string[]): ParsedSetupArgs {
  let all = false;
  let dryRun = false;
  let yes = false;
  let only: SetupComponent[] | null = null;
  let packageManager: SetupPackageManager | null = null;
  let mcp: boolean | null = null;
  let agentUi: boolean | null = null;
  let airplay: boolean | null = null;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === '--all') all = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--yes' || arg === '-y') yes = true;
    else if (arg === '--airplay' || arg === '--no-airplay') {
      const enabled = arg === '--airplay';
      if (airplay !== null && airplay !== enabled) throw new Error('Use either --airplay or --no-airplay, not both.');
      airplay = enabled;
    }
    else if (arg === '--mcp') {
      if (mcp === false) throw new Error('Use either --mcp or --no-mcp, not both.');
      mcp = true;
    } else if (arg === '--no-mcp') {
      if (mcp === true) throw new Error('Use either --mcp or --no-mcp, not both.');
      mcp = false;
    } else if (arg === '--agent-ui') {
      if (agentUi === false) throw new Error('Use either --agent-ui or --headless-agent, not both.');
      agentUi = true;
    } else if (arg === '--headless-agent') {
      if (agentUi === true) throw new Error('Use either --agent-ui or --headless-agent, not both.');
      agentUi = false;
    }
    else if (arg === '--only') only = parseComponents(args[++index]);
    else if (arg.startsWith('--only=')) only = parseComponents(arg.slice('--only='.length));
    else if (arg === '--package-manager') packageManager = parsePackageManager(args[++index]);
    else if (arg.startsWith('--package-manager=')) packageManager = parsePackageManager(arg.slice('--package-manager='.length));
    else throw new Error(`Unknown setup option: ${arg}\nRun radiocli setup --help.`);
  }

  if (all && only) throw new Error('Use either --all or --only, not both.');
  if (agentUi !== null && mcp !== true) throw new Error('--agent-ui and --headless-agent require --mcp.');
  return {all, dryRun, yes, only, packageManager, mcp, agentUi, airplay};
}

async function finishMcpSetup(enabled: boolean | null, agentUi: boolean | null, dryRun: boolean, output: Writable): Promise<void> {
  if (enabled === null) return;
  if (dryRun) {
    output.write(`\nAgent integration: would be ${enabled ? 'enabled and installed for detected MCP clients' : 'disabled and removed from detected MCP clients'}.\n`);
    return;
  }
  const entry = process.argv[1];
  if (!entry) throw new Error('Could not locate the RadioCLI executable for MCP setup.');
  const results = await configureMcpIntegrations(enabled, {nodePath: process.execPath, cliPath: realpathSync(entry)}, output);
  const failed = results.filter(result => result.status === 'failed');
  if (failed.length > 0) {
    throw new Error(`Playback setup finished, but ${failed.length} agent integration${failed.length === 1 ? '' : 's'} failed: ${failed.map(result => result.client).join(', ')}. Run radiocli mcp status for details.`);
  }
  if (enabled) {
    const store = new JsonLibraryStore();
    const current = store.snapshot().settings.agentControl ?? defaultAgentControlSettings;
    const openUiOnPlay = agentUi ?? current.openUiOnPlay;
    if (openUiOnPlay !== current.openUiOnPlay) {
      store.updateSettings({agentControl: {...current, openUiOnPlay}});
    }
    output.write(openUiOnPlay
      ? '\nAgent playback: terminal TUI enabled (default). The host OS may request app-control permission on first use.\n'
      : '\nAgent playback: headless; no separate terminal window or app-control permission is needed.\n');
  }
}

function parseComponents(value: string | undefined): SetupComponent[] {
  const values = value?.split(',').map(item => item.trim().toLowerCase()).filter(Boolean) ?? [];
  if (values.length === 0 || values.some(value => !components.includes(value as SetupComponent))) {
    throw new Error('--only accepts a comma-separated list of: mpv, ffmpeg, vlc.');
  }
  return components.filter(component => values.includes(component));
}

function parsePackageManager(value: string | undefined): SetupPackageManager {
  if (!value || !packageManagers.includes(value as SetupPackageManager)) {
    throw new Error(`--package-manager accepts: ${packageManagers.join(', ')}.`);
  }
  return value as SetupPackageManager;
}

function defaultComponents(platform: NodeJS.Platform, all: boolean): SetupComponent[] {
  if (all) return [...components];
  return platform === 'darwin' ? ['mpv', 'ffmpeg'] : ['mpv'];
}

function detectInstalledComponents(hasCommand: (command: string) => boolean): Record<SetupComponent, boolean> {
  return {
    mpv: hasCommand('mpv'),
    ffmpeg: hasCommand('ffmpeg') && hasCommand('ffplay'),
    vlc: hasCommand('vlc') || hasCommand('cvlc')
  };
}

async function promptForComponents({
  platform,
  installed,
  output,
  prompt
}: {
  platform: NodeJS.Platform;
  installed: Record<SetupComponent, boolean>;
  output: Writable;
  prompt(question: string, defaultValue: boolean): Promise<boolean>;
}): Promise<SetupComponent[]> {
  output.write('Choose components (installed items will be skipped):\n');
  const selected: SetupComponent[] = [];
  if (await prompt(`  mpv      Full playback controls${installed.mpv ? ` ${separator(output)} installed` : ''}`, true)) selected.push('mpv');
  if (await prompt(`  FFmpeg   ${platform === 'darwin' ? 'AirPlay + ' : ''}ffplay fallback${installed.ffmpeg ? ` ${separator(output)} installed` : ''}`, platform === 'darwin')) selected.push('ffmpeg');
  if (await prompt(`  VLC      Additional playback fallback${installed.vlc ? ` ${separator(output)} installed` : ''}`, false)) selected.push('vlc');
  return selected;
}

async function promptYesNo(input: Readable, output: Writable, question: string, defaultValue: boolean): Promise<boolean> {
  const reader = createInterface({input, output, terminal: true});
  try {
    const answer = (await reader.question(`${question} ${defaultValue ? '(Y/n)' : '(y/N)'} `)).trim().toLowerCase();
    if (!answer) return defaultValue;
    return answer === 'y' || answer === 'yes';
  } finally {
    reader.close();
  }
}

function printPlan(plan: SetupPlan, output: Writable): void {
  output.write('\nInstallation plan\n');
  for (const command of plan.commands.filter(command => command.component === null)) {
    output.write(`  ${pendingMark(output)} ${command.label} ${separator(output)} ${command.display}\n`);
  }
  for (const component of plan.selected) {
    if (plan.installed[component]) output.write(`  ${successMark(output)} ${componentLabel(component)} already installed\n`);
    else {
      const command = plan.commands.find(candidate => candidate.component === component);
      output.write(`  ${pendingMark(output)} ${componentLabel(component)} ${separator(output)} ${command ? command.display : 'manual installation required'}\n`);
    }
  }
  if (plan.selected.length === 0) output.write('  No components selected\n');
}

async function runInstallCommand(command: SetupCommand, output: Writable, platform: NodeJS.Platform): Promise<void> {
  const terminal = setupTerminal(output);
  const visible = command.program === 'doas';
  const interactive = terminal.interactive && !terminal.reduceMotion && !visible;
  const startedAt = Date.now();
  let timer: NodeJS.Timeout | undefined;
  let frame = 0;
  let stderr = '';
  let stdout = '';

  if (interactive) {
    timer = setInterval(() => {
      output.write(`\r${progressFrame(command.label, frame++, Date.now() - startedAt, output)}`);
    }, 90);
  } else {
    output.write(`  installing ${command.label}...\n`);
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const invocation = packageCommandInvocation(command, platform, resolveCommand);
      const child = spawn(invocation.program, invocation.args, {shell: false, stdio: visible ? 'inherit' : ['ignore', 'pipe', 'pipe']} satisfies SpawnOptions);
      child.stdout?.on('data', chunk => { stdout = tail(`${stdout}${String(chunk)}`); });
      child.stderr?.on('data', chunk => { stderr = tail(`${stderr}${String(chunk)}`); });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(new Error(`${command.display} exited with code ${code}.${formatCommandDetail(stderr || stdout)}`)));
    });
    if (timer) clearInterval(timer);
    if (interactive) output.write(`\r${clearLine()}  ${successMark(output)} ${command.label} ready ${formatElapsed(Date.now() - startedAt)}\n`);
    else output.write(`  ready ${command.label} ${formatElapsed(Date.now() - startedAt)}\n`);
  } catch (error) {
    if (timer) clearInterval(timer);
    if (interactive) output.write(`\r${clearLine()}  ${failureMark(output)} ${command.label} failed ${formatElapsed(Date.now() - startedAt)}\n`);
    else output.write(`  failed ${command.label} ${formatElapsed(Date.now() - startedAt)}\n`);
    throw error;
  }
}

function progressFrame(label: string, frame: number, elapsedMs: number, output: Writable): string {
  const width = 18;
  const segment = 5;
  const travel = width - segment;
  const cycle = travel * 2;
  const offset = frame % cycle;
  const start = offset <= travel ? offset : cycle - offset;
  const unicode = setupTerminal(output).unicode;
  const bar = Array.from({length: width}, (_, index) => index >= start && index < start + segment ? (unicode ? '█' : '#') : (unicode ? '░' : '.')).join('');
  const patience = elapsedMs >= 45_000 ? ` ${unicode ? '·' : '-'} still working, large packages can take several minutes` : '';
  return `${clearLine()}  ${accent(output, unicode ? '◒' : '*')} ${accent(output, `[${bar}]`)} Installing ${label} ${formatElapsed(elapsedMs)}${patience}`;
}

async function printVerification(output: Writable, {platform, osRelease, env, release, hasCommand, getUid, linuxAirPlayEnabled, verifyPlayback = verifyLocalPlayback}: {
  platform: NodeJS.Platform;
  osRelease: string;
  env: NodeJS.ProcessEnv;
  release: string;
  hasCommand(command: string): boolean;
  getUid?: () => number | undefined;
  linuxAirPlayEnabled: boolean;
  verifyPlayback?: typeof verifyLocalPlayback;
}) {
  clearCommandCache();
  const backends = detectPlaybackBackends({platform, env, release, hasCommand, settings: {linuxAirPlayEnabled}});
  output.write('\nVerification\n');
  output.write(`  Playback backends: ${backends.join(', ') || 'none'}\n`);
  for (const line of playbackBackendStatusLines(backends, platform, osRelease, {hasCommand, getUid}).slice(0, 3)) output.write(`  ${line}\n`);
  const rehearsals = await verifyPlayback(backends, {platform, env});
  for (const rehearsal of rehearsals) output.write(`  decoder_${rehearsal.backend}=${rehearsal.status} ${rehearsal.message}\n`);
  if (rehearsals.length === 0) output.write('  decoder=unverified No local playback backend is available for a rehearsal.\n');
  output.write('  physical_output=unverified Play a station on your intended speakers, headphones, or AirPlay receiver to verify that path.\n');
  if (rehearsals.some(item => item.status !== 'passed')) output.write('  Playback needs attention. Run radiocli doctor --playback for a repeatable local check.\n');
  if (!backends.length) output.write('\nNo player is installed, so RadioCLI cannot play stations yet.\n');
  return rehearsals;
}

function writeHeader(output: Writable): void {
  output.write(`${accent(output, 'RADIOCLI')}  SETUP RECEIVER\n`);
  output.write(`${accent(output, setupTerminal(output).unicode ? '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━' : '------------------------------------')}\n`);
}

function isInteractive(input: Readable, output: Writable): boolean {
  return Boolean((input as NodeJS.ReadStream).isTTY && (output as NodeJS.WriteStream).isTTY);
}

function accent(output: Writable, value: string): string {
  const level = setupTerminal(output).colorLevel;
  const color = level === 3 ? '38;2;116;242;138' : level === 2 ? '38;5;120' : '32';
  return level > 0 ? `\u001b[${color}m${value}\u001b[0m` : value;
}

function successMark(output: Writable): string {
  return accent(output, setupTerminal(output).unicode ? '✓' : '+');
}

function pendingMark(output: Writable): string {
  return accent(output, setupTerminal(output).unicode ? '◆' : '*');
}

function failureMark(output: Writable): string {
  const terminal = setupTerminal(output);
  const value = terminal.unicode ? '✗' : 'x';
  const color = terminal.colorLevel === 3 ? '38;2;255;95;135' : terminal.colorLevel === 2 ? '38;5;204' : '31';
  return terminal.colorLevel > 0 ? `\u001b[${color}m${value}\u001b[0m` : value;
}

function setupTerminal(output: Writable) {
  const stream = output as NodeJS.WriteStream;
  return resolveTerminalCapabilities(process.env, {isTTY: Boolean(stream.isTTY), colorDepth: stream.getColorDepth?.()});
}

function separator(output: Writable): string {
  return setupTerminal(output).unicode ? '·' : '-';
}

function clearLine(): string {
  return '\u001b[2K';
}

function formatElapsed(elapsedMs: number): string {
  return `${Math.max(0, Math.floor(elapsedMs / 1000))}s`;
}

function tail(value: string, length = 4000): string {
  return value.length > length ? value.slice(-length) : value;
}

function formatCommandDetail(value: string): string {
  const detail = value.trim().split('\n').slice(-3).join(' ').trim();
  return detail ? ` ${detail}` : '';
}

async function runVisibleCommand(program: string, args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(program, args, {stdio: 'inherit'});
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`${program} ${args.join(' ')} exited with code ${code}.`)));
  });
}
