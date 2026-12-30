# NewMap releases

## 1.0.0

First stable SDK and portable viewer. The optional writer preserves existing v1 UUIDs. The MCP schema now advertises flight, style and region values. See COMPATIBILITY.md for the hosted and standalone interfaces.

## 1.0.0-rc.2

Optional PostgreSQL map store and transactional UUID-preserving import. The default viewer remains stateless.


## 0.3.0-rc.1
- Added the SVG engine, two-map demo and a separate local personal map renderer.

## 0.1.0-alpha.4
- Added coordinate input, local place packs, 8,802 airports and 4,822 country and region label points.

## 0.1.0-alpha.3
- Added offline.html with a built-in global city index and an atlas staging utility.
- Added an opt-in street renderer interface, timeout recovery and selection synchronization.
- Preserved polygons and routes when adding search results.

## 0.1.0-alpha.2
- Separated nearby itinerary stops and labeled schematic views at city scale.
- Added coverage for selection and fitting at capped zoom.

## 0.1.0-alpha.1
- First preview of the standalone SDK, HTML viewer, REST and MCP service.
