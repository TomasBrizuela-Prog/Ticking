"""Models the low poly stadium seat that is instanced when a section is opened.

    blender --background --python build_chair.py -- <out.glb>

It is white with its own soft shading baked into vertex colors, so the instance color tints it.
Its origin is on the floor and it faces +Z once exported.
"""

import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import lighting  # noqa: E402
from geometry import MeshBuilder  # noqa: E402


def shell(mesh, rows, material):
    """A thin curved shell through (y, z, half width) rows: the seat and back in one piece."""
    columns = (-1.0, -0.6, 0.0, 0.6, 1.0)
    bend = (0.05, 0.015, 0.0, 0.015, 0.05)
    thickness = 0.035
    for side, facing in ((1, (0, 1, 1)), (-1, (0, -1, -1))):
        for i in range(len(rows) - 1):
            for j in range(len(columns) - 1):
                points = []
                for r, c in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                    y, z, half = rows[r]
                    shift = 0 if side == 1 else -thickness
                    points.append((columns[c] * half, y + shift * 0.6, z + bend[c] + shift * 0.8))
                mesh.face(points, material, facing, strip=f"shell{side}")


def main():
    out_path = sys.argv[sys.argv.index("--") + 1]
    lighting.reset_scene((0.75, 0.75, 0.75))
    white = lighting.diffuse("chair", (0.9, 0.9, 0.9))
    mesh = MeshBuilder("CHAIR")
    shell(
        mesh,
        [
            (0.43, 0.2, 0.19),
            (0.45, 0.02, 0.2),
            (0.44, -0.12, 0.19),
            (0.52, -0.19, 0.19),
            (0.7, -0.23, 0.2),
            (0.86, -0.26, 0.17),
        ],
        white,
    )
    for x in (-0.19, 0.19):
        mesh.beam((x, 0.0, -0.08), (x, 0.42, -0.06), 0.045, white)
        mesh.beam((x, 0.56, -0.17), (x, 0.56, 0.12), 0.04, white)
    chair = mesh.build()
    lighting.sun_light("key", 60, 30, 1.2, (1, 1, 1))
    lighting.bake_vertex_colors([chair], samples=256)
    lighting.export_glb(out_path, [chair])
    print(f"CHAIR vertices={len(chair.data.vertices)} light={lighting.average_color([chair])}")


main()
