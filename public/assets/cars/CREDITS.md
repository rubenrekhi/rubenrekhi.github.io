# Cars

All car models are from Kenney's **Car Kit 3.1** (released 24 July 2022, last updated 2 April 2026), by Kenney (www.kenney.nl).
Licence: **CC0 1.0** Universal, https://creativecommons.org/publicdomain/zero/1.0/. Crediting is optional; we credit anyway.
Source: https://kenney.nl/assets/car-kit. The identical zip (`kenney_car-kit_3.1.zip`, SHA-256 fac7daca…f3d0c4) is also on Kenney's OpenGameArt page: https://opengameart.org/content/car-kit

| File | Model | Used as (vehicles.js kind) | Author | Source | Licence |
|---|---|---|---|---|---|
| sedan.glb | Sedan | sedan | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| hatchback-sports.glb | Hatchback (sports) | hatchback | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| taxi.glb | Taxi | cab | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| van.glb | Van | van | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| truck.glb | Truck (pickup) | pickup | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| delivery.glb | Delivery truck | bus (the kit has no bus) | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| sedan-sports.glb | Sedan (sports) | sports (the hidden car) | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |
| Textures/colormap.png | Shared palette texture | all of the above | Kenney | https://kenney.nl/assets/car-kit | CC0 1.0 |

The files are unmodified. At load time, src/world/car-models.js reads the palette to bake paint, glass, light and trim masks. It then applies clearcoat paint (random colours for traffic) and drives the separate wheel nodes.
