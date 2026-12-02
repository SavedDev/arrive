import { useApp } from '@/state/app';
import { LocateFixed } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import { Notice } from './ui';
export type PlaceMapProps = {
  coordinate?: LatLng;
  onSelect: (coordinate: LatLng) => void;
  height?: number;
  /**
   * Shows a "current location" button over the map. Resolves to where you are (or undefined
   * when it can't); the pin moves there and the map follows.
   */
  onLocate?: () => Promise<LatLng | undefined>;
};
export default function PlaceMap({ coordinate, onSelect, height = 220, onLocate }: PlaceMapProps) {
  const { colors } = useApp();
  const map = useRef<MapView>(null);
  const [locating, setLocating] = useState(false);
  if (Platform.OS === 'android' && !process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY)
    return (
      <Notice text="Map selection needs Google Maps configuration in this Android build. Search for a place or use your current location instead." />
    );
  const center = coordinate || { latitude: 39.5, longitude: -98.35 };
  async function locate() {
    if (!onLocate || locating) return;
    setLocating(true);
    try {
      const here = await onLocate();
      if (!here) return;
      onSelect(here);
      map.current?.animateToRegion({ ...here, latitudeDelta: 0.008, longitudeDelta: 0.008 }, 400);
    } finally {
      setLocating(false);
    }
  }
  return (
    <View style={{ height, borderRadius: 20, overflow: 'hidden' }}>
      <MapView
        ref={map}
        accessibilityLabel="Choose your place on the map"
        style={{ flex: 1 }}
        initialRegion={{
          ...center,
          latitudeDelta: coordinate ? 0.008 : 40,
          longitudeDelta: coordinate ? 0.008 : 40,
        }}
        onPress={(e) => onSelect(e.nativeEvent.coordinate)}
        showsUserLocation={false}
        showsMyLocationButton={false}
      >
        {coordinate && (
          <Marker
            coordinate={coordinate}
            draggable
            onDragEnd={(e) => onSelect(e.nativeEvent.coordinate)}
            pinColor="#287B5A"
            title="Your selected place"
          />
        )}
      </MapView>
      {onLocate && (
        // Top right of the map.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use my current location"
          hitSlop={6}
          onPress={() => void locate()}
          style={({ pressed }) => ({
            position: 'absolute',
            right: 12,
            top: 12,
            width: 46,
            height: 46,
            borderRadius: 23,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surface,
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.18)',
            opacity: pressed ? 0.7 : 1,
          })}
        >
          {locating ? (
            <ActivityIndicator color={colors.green} />
          ) : (
            <LocateFixed size={21} color={colors.green} />
          )}
        </Pressable>
      )}
    </View>
  );
}
