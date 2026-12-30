<script lang="ts">
  import TravelMap from './TravelMap.svelte'
  import { trip } from './trip'

  let document = $state(trip)
  let selected = $state<string | null>(null)

  function addSeville() {
    document.markers.push({ id: 'svq', label: 'Seville', coordinates: [-5.98, 37.39] })
    document.routes![0].stops.push('svq')
  }
</script>

<TravelMap {document} onSelect={id => (selected = id)} />
<button onclick={addSeville} disabled={document.markers.length > 3}>Add Seville</button>
<p>Selected: {document.markers.find(m => m.id === selected)?.label ?? 'nothing'}</p>
