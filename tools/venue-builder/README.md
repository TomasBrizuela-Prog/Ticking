# Venue builder

Builds the 3D models of the venues that have one, from their spec in
`backend/src/main/resources/seed/venues.json` and the night colors in
`frontend/src/styles/_tokens.scss`. The result is committed to `frontend/public/venues/<id>/`, so
building the application never needs Blender.

```bash
cd frontend
npm run venues:build
```

- Needs Blender; built with **5.3.1**. It is found through the `BLENDER` variable, the `PATH` or
  the default Windows folder. Python comes with Blender.
- `make-monumental-spec.mjs` writes the Monumental spec into the seed from its high level geometry.
  Run it, then `reprice-seed-events.mjs`, when stands, tiers or sections change.
- `bpy/build_venue.py` models the stadium and bakes its lighting with Cycles into vertex colors;
  `bpy/build_chair.py` makes the seat that is instanced.
- `optimize.mjs` compresses with glTF Transform: quantization, meshopt and a KTX2 seat texture.
- After rebuilding, raise `revision` in the spec: it busts the cache and updates local venues.
- `bpy/geometry.py` mirrors `frontend/src/app/core/venue/stadium-geometry.ts`: change both together.
