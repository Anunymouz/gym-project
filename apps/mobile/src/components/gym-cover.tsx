import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BarbellIcon } from '@/components/icons';

/**
 * Gym cover photo. Gyms upload their own photos; while one loads it fades in, and if there is
 * none (or it fails) a branded cover is shown instead of a broken image.
 */
export function GymCover({ uri, height, name }: { uri: string | null; height: number; name: string }) {
  const [failed, setFailed] = useState(false);
  const showPhoto = !!uri && !failed;
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <BrandCover />
      {showPhoto && (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={350}
          cachePolicy="memory-disk"
          accessibilityLabel={`Photo of ${name}`}
          onError={() => setFailed(true)}
        />
      )}
      {showPhoto && <LinearGradient colors={['transparent', 'rgba(0,0,0,0.45)']} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

function BrandCover() {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#1F2225' }]}>
      <View style={styles.glyph}>
        <BarbellIcon size={96} color="rgba(255,255,255,0.14)" weight="duotone" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  glyph: { position: 'absolute', right: 18, bottom: -10, transform: [{ rotate: '-18deg' }] },
});
