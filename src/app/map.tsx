import PlaceMap from '@/components/place-map';
import { Button, Notice, Screen, goBack } from '@/components/ui';
import { errorMessage } from '@/lib/domain';
import { mapStart, pickOnMap, type Coordinate } from '@/lib/map-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

// Fine-tunes a place's pin. Opened from the place editor, which gets the pin back on Done.
export default function MapSheet() {
  const [coordinate, setCoordinate] = useState<Coordinate | undefined>(mapStart);
  const [error, setError] = useState('');
  const { height } = useWindowDimensions();
  // The map's current location button: moves the pin to where you are now.
  async function locate() {
    setError('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted)
        throw new Error('Location access is off. Drag the pin or tap the map instead.');
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      return { latitude: coords.latitude, longitude: coords.longitude };
    } catch (e) {
      setError(errorMessage(e));
      return undefined;
    }
  }
  return (
    <Screen
      modal
      scroll={false}
      title="Adjust the pin"
      subtitle="Drag the pin, or tap the map, to mark the exact spot."
    >
      <PlaceMap
        coordinate={coordinate}
        onSelect={(c) => {
          setError('');
          setCoordinate(c);
        }}
        onLocate={locate}
        height={Math.max(300, height - 330 - (error ? 60 : 0))}
      />
      {!!error && (
        <View style={{ marginTop: 12 }}>
          <Notice error text={error} />
        </View>
      )}
      <Button
        label="Use this spot"
        disabled={!coordinate}
        onPress={() => {
          if (coordinate) pickOnMap(coordinate);
          goBack();
        }}
        style={{ marginTop: 18 }}
      />
    </Screen>
  );
}
