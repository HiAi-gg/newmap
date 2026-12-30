import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TravelMap } from './TravelMap'
import { trip } from './trip'

function App() {
  const [document, setDocument] = useState(trip)
  const [selected, setSelected] = useState<string | null>(null)
  const addSeville = () => setDocument({
    ...document,
    markers: [...document.markers, { id: 'svq', label: 'Seville', coordinates: [-5.98, 37.39] }],
    routes: [{ id: 'trip', mode: 'flight', stops: ['lis', 'opo', 'mad', 'svq'] }],
  })
  return <>
    <TravelMap document={document} onSelect={setSelected} />
    <button onClick={addSeville} disabled={document.markers.length > 3}>Add Seville</button>
    <p>Selected: {document.markers.find(m => m.id === selected)?.label ?? 'nothing'}</p>
  </>
}

createRoot(window.document.getElementById('app')!).render(<StrictMode><App /></StrictMode>)
