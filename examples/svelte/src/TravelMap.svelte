<script lang="ts">
  import { createMap, type MapSpec } from '@hiai-gg/newmap'

  let { document, onSelect }: { document: MapSpec; onSelect?: (id: string | null) => void } = $props()
  let map: ReturnType<typeof createMap> | undefined

  function show(host: HTMLElement) {
    map = createMap(host, { document, onSelect: id => onSelect?.(id) })
    return { destroy: () => map?.destroy() }
  }
  $effect(() => { const next = $state.snapshot(document) as MapSpec; map?.update(next) })
</script>

<div use:show style="height:480px"></div>
