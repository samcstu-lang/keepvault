import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORM_META, RADIUS } from '../theme';
import { Platform } from '../types';

interface PlatformBadgeProps {
  platform: Platform;
  compact?: boolean;
}

export function PlatformBadge({ platform, compact = false }: PlatformBadgeProps) {
  const meta = PLATFORM_META[platform];
  return (
    <View style={[styles.badge, { backgroundColor: meta.bg }]}>
      <Ionicons name={meta.icon} size={compact ? 11 : 13} color={meta.color} />
      <Text style={[styles.label, { color: meta.color, fontSize: compact ? 10 : 11 }]}>
        {compact ? meta.shortLabel : meta.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    alignSelf: 'flex-start',
  },
  label: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
