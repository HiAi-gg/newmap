import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as MapLibre from '@maplibre/maplibre-react-native';
import { NewMapView, openFreeStreets, type MapSpec, type NewMapHandle } from '@hiai-gg/newmap/react-native';

const trip: MapSpec = {
  version: 1,
  title: 'Portugal and Spain',
  markers: [
    { id: 'lisbon', label: 'Lisbon', coordinates: [-9.14, 38.72] },
    { id: 'porto', label: 'Porto', coordinates: [-8.61, 41.15] },
    { id: 'madrid', label: 'Madrid', coordinates: [-3.7, 40.42] },
  ],
  routes: [
    { id: 'north', mode: 'drive', stops: ['lisbon', 'porto'] },
    { id: 'east', mode: 'flight', stops: ['porto', 'madrid'] },
  ],
};
// Keep it outside the component, so that it is made once. Leave it out for a map that never uses the network.
const streets = openFreeStreets(MapLibre);

export default function App() {
  const map = useRef<NewMapHandle>(null);
  const [selected, select] = useState<string | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <NewMapView ref={map} document={trip} theme="auto" streets={streets} selected={selected} onSelect={select} />
      <Pressable accessibilityRole="button" onPress={() => map.current?.play()} style={{ position: 'absolute', left: 16, bottom: 40, padding: 14, borderRadius: 10, backgroundColor: '#fff' }}>
        <Text>Play the journey</Text>
      </Pressable>
    </View>
  );
}
