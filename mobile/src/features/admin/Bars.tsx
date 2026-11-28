/* Two-series bar chart (leads and installs per month) drawn with plain views, like the website's Bars. */
import { View } from 'react-native';

import { T } from '../../ui/text';
import { colors } from '../../ui/theme';

export type BarSeries = { key: string; name: string; color: string };

export function Bars({ data, series, height = 180 }: { data: Record<string, number | string>[]; series: BarSeries[]; height?: number }) {
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ height: height + 18, flexDirection: 'row', alignItems: 'flex-end', gap: 6, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {data.map((d) => (
          <View key={String(d.label)} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height }}>
              {series.map((s) => {
                const v = Number(d[s.key]) || 0;
                return (
                  <View key={s.key} accessibilityLabel={`${d.label} ${s.name} ${v}`} style={{ width: 10, alignItems: 'center', justifyContent: 'flex-end', height }}>
                    <T s={9} c={colors.muted} lh={12} raw>{v || ''}</T>
                    <View style={{ width: 10, height: Math.max(v ? 3 : 0, Math.round((v / max) * (height - 14))), borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: s.color }} />
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {data.map((d) => (
          <View key={String(d.label)} style={{ flex: 1, alignItems: 'center' }}>
            <T s={10} c={colors.muted} lh={14} raw numberOfLines={1}>{String(d.label)}</T>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'center' }}>
        {series.map((s) => (
          <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: s.color }} />
            <T s={12} c={colors.muted}>{s.name}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
