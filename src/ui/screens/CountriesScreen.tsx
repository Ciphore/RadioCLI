import React, {useMemo} from 'react';
import {Box, Text} from 'ink';
import type {Country, ThemeName} from '../../types.js';
import {Menu, Pointer} from '../components/Menu.js';
import {ScreenHeader} from '../components/ScreenHeader.js';
import {textMuted, themeAccent} from '../theme.js';
import {visibleWindow} from '../list-window.js';
import {displayWidth} from '../format.js';
import {AdaptiveMarquee} from '../components/AdaptiveMarquee.js';

type CountriesProps = {
  countries: Country[];
  selected: number;
  loading: boolean;
  filter: string;
  editingFilter: boolean;
  theme: ThemeName;
  pageSize: number;
  width: number;
  reduceMotion?: boolean;
};

export function CountriesScreen({
  countries,
  selected,
  loading,
  filter,
  editingFilter,
  theme,
  pageSize,
  width,
  reduceMotion = false
}: CountriesProps): React.ReactElement {
  const window = visibleWindow(countries, selected, pageSize);
  const rowWidth = Math.max(24, width - 2);
  const countWidth = useMemo(
    () => Math.max(12, Math.min(22, Math.max(...countries.map(country => `${country.stationCount.toLocaleString()} stations`.length), 12))),
    [countries]
  );
  // Keep the metadata column fixed while the viewport scrolls. Forty-two cells
  // accommodates long directory names such as Lao People's Democratic Republic
  // plus its country code, while narrow terminals still receive a bounded row.
  const countryWidth = Math.min(42, Math.max(8, rowWidth - countWidth - 4));

  return (
    <Box flexDirection="column">
      <ScreenHeader
        title="Countries"
        subtitle={editingFilter ? 'Filtering countries — type to narrow the list' : 'Browse the worldwide country directory'}
        width={width}
        theme={theme}
        right={filter ? `filter: ${filter}` : undefined}
      />
      {loading ? <Text color={textMuted}>Loading countries from Radio Browser…</Text> : null}
      {!loading ? (
        <Box marginTop={1} flexDirection="column">
          <Text color={textMuted}>
            Showing {countries.length ? window.start + 1 : 0}-{window.end} of {countries.length}
          </Text>
          <Menu
            items={window.items}
            selected={selected - window.start}
            keyFor={country => country.code}
            render={(country, _index, active) => {
              const code = ` (${country.code})`;
              const nameWidth = Math.max(3, countryWidth - displayWidth(code));
              return (
                <Box height={1} width={rowWidth}>
                  <Pointer active={active} />
                  <Box width={countryWidth}>
                    <Text color={active ? themeAccent(theme) : undefined} bold={active}>
                      <AdaptiveMarquee text={country.name} width={nameWidth} active={active} reduceMotion={reduceMotion} />
                    </Text>
                    <Text color={textMuted}>{code}</Text>
                  </Box>
                  <Box width={2} />
                  <Box width={countWidth}>
                    <Text color={textMuted}>{country.stationCount.toLocaleString()} stations</Text>
                  </Box>
                </Box>
              );
            }}
          />
        </Box>
      ) : null}
    </Box>
  );
}
