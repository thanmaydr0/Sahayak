import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LegacyCounselorRedirect() {
  const params = useLocalSearchParams<{ initialPrompt?: string | string[] }>();
  const initialPrompt = Array.isArray(params.initialPrompt) ? params.initialPrompt[0] : params.initialPrompt;

  return (
    <Redirect
      href={{
        pathname: '/(tabs)/voice',
        params: initialPrompt ? { initialPrompt } : {},
      }}
    />
  );
}
