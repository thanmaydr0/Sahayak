import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { radii } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';

export default function NotFoundScreen() {
  const { colors } = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: 'Oops!' }} />
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
          <Text style={[styles.title, { color: colors.ink }]}>This screen does not exist</Text>
          <Text style={[styles.body, { color: colors.muted }]}>
            Return to Sahayak’s home dashboard to browse scholarships, cases, or voice help.
          </Text>
          <Link href="/" style={[styles.link, { backgroundColor: colors.primary }]}>
            <Text style={[styles.linkText, { color: colors.onPrimary }]}>Go to home screen</Text>
          </Link>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  card: { alignItems: 'center', borderRadius: radii.card, borderWidth: 1, padding: 24, width: '100%' },
  title: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' },
  link: { borderRadius: radii.control, marginTop: 18, paddingHorizontal: 18, paddingVertical: 12 },
  linkText: { fontSize: 13, fontWeight: '800' },
});
