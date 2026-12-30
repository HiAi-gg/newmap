import { useEffect, useRef } from 'react'
import { createMap, type MapSpec } from '@hiai-gg/newmap'

type Props = { document: MapSpec; onSelect?: (id: string | null) => void }

export function TravelMap({ document, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<ReturnType<typeof createMap>>(null)
  const select = useRef(onSelect)
  select.current = onSelect

  useEffect(() => {
    map.current = createMap(host.current!, { document, onSelect: id => select.current?.(id) })
    return () => map.current?.destroy()
  }, [])
  useEffect(() => { map.current?.update(document) }, [document])

  return <div ref={host} style={{ height: 480 }} />
}
