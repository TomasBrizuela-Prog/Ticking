"""Models a stadium from its VenueSpec, bakes its lighting and exports a GLB.

    blender --background --python build_venue.py -- <spec.json> <colors.json> <out.glb>
"""

import json
import math
import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import lighting  # noqa: E402
from geometry import MeshBuilder, arc_points, ring_point  # noqa: E402

# Metres between the vertices of a row: it is also the resolution of the baked light.
ROW_SPACING = 2.2
AISLE_DEGREES = 0.45
# Height of each LED ribbon above (or below) the first row of its tier.
BOARDS = {"baja": (-1.15, 0.3), "media": (-2.9, -0.1), "alta": (-2.8, -0.1)}
UP = (0, 1, 0)


def inward(x, z):
    length = math.hypot(x, z) or 1.0
    return (-x / length, 0, -z / length)


class Stadium:
    def __init__(self, spec, materials):
        self.spec = spec
        self.footprint = spec["footprint"]
        self.materials = materials
        self.tiers = {tier["id"]: tier for tier in spec["tiers"]}

    def strip(self, mesh, start, end, near, far, material, facing=None, uv=None, spacing=ROW_SPACING):
        """A band along the ring between two (offset, height) edges."""
        first = arc_points(self.footprint, start, end, near[0], spacing)
        steps = len(first) - 1
        second = [
            ring_point(self.footprint, start + (end - start) * i / steps, far[0])
            for i in range(steps + 1)
        ]
        strip_id = f"{material.name}:{len(mesh.faces)}"
        for i in range(steps):
            a, b = first[i], first[i + 1]
            points = [
                (a[0], near[1], a[1]),
                (b[0], near[1], b[1]),
                (second[i + 1][0], far[1], second[i + 1][1]),
                (second[i][0], far[1], second[i][1]),
            ]
            uvs = None
            if uv:
                u0, u1 = a[2] / uv["scale"], b[2] / uv["scale"]
                uvs = [(u0, uv["v0"]), (u1, uv["v0"]), (u1, uv["v1"]), (u0, uv["v1"])]
            mesh.face(points, material, facing or inward(a[0], a[1]), uvs, strip_id)

    def rows(self, mesh, start, end, tier, first_row, count, seat_material):
        """Treads, risers, seat pans and seat backs of a block of rows."""
        depth, rise = tier["rowDepth"], tier["rise"]
        concrete = self.materials["concrete"]
        pitch = self.spec["seatPitch"]
        for index in range(count):
            step = first_row - 1 + index
            offset = tier["offset"] + step * depth
            height = tier["height"] + step * rise
            front, back = offset - depth / 2, offset + depth / 2
            self.strip(mesh, start, end, (front, height), (back, height), concrete, UP)
            self.strip(mesh, start, end, (front, height - rise), (front, height), concrete)
            self.strip(
                mesh, start, end, (offset - 0.18, height + 0.42), (offset + 0.14, height + 0.45),
                seat_material, UP, {"scale": pitch, "v0": 0.3, "v1": 0.5},
            )
            self.strip(
                mesh, start, end, (offset + 0.14, height + 0.4), (offset + 0.27, height + 0.92),
                seat_material, None, {"scale": pitch, "v0": 0.0, "v1": 1.0},
            )

    def section(self, sector):
        mesh = MeshBuilder(f"SEC_{sector['id']}")
        self.rows(
            mesh, sector["from"], sector["to"], self.tiers[sector["tier"]], sector["firstRow"],
            len(sector["rowSeats"]), self.materials["seat"],
        )
        return mesh.build()

    def rows_of_tier(self, tier_id):
        return max(
            sector["firstRow"] - 1 + len(sector["rowSeats"])
            for sector in self.spec["sectors"]
            if sector["tier"] == tier_id
        )

    def closed_stands(self):
        """Stands with no section on sale: the same rows, in the dark behind the stage."""
        on_sale = {sector["stand"] for sector in self.spec["sectors"]}
        mesh = MeshBuilder("STRUCTURE_closed_stands")
        for stand in self.spec["stands"]:
            if stand["id"] in on_sale:
                continue
            for tier in self.spec["tiers"]:
                self.rows(
                    mesh, stand["from"], stand["to"], tier, 1, self.rows_of_tier(tier["id"]),
                    self.materials["seat_closed"],
                )
        return mesh.build()

    def aisles(self):
        mesh = MeshBuilder("STRUCTURE_aisles")
        stairs = self.materials["stairs"]
        for sector in self.spec["sectors"]:
            tier = self.tiers[sector["tier"]]
            edges = (
                (sector["from"] - AISLE_DEGREES, sector["from"]),
                (sector["to"], sector["to"] + AISLE_DEGREES),
            )
            for index in range(len(sector["rowSeats"])):
                step = sector["firstRow"] - 1 + index
                offset = tier["offset"] + step * tier["rowDepth"]
                height = tier["height"] + step * tier["rise"]
                front, back = offset - tier["rowDepth"] / 2, offset + tier["rowDepth"] / 2
                for start, end in edges:
                    self.strip(mesh, start, end, (front, height), (back, height), stairs, UP)
                    self.strip(mesh, start, end, (front, height - tier["rise"]), (front, height), stairs)
        return mesh.build()

    def shell(self):
        """Walls between tiers, walkways, the outer wall and its columns."""
        mesh = MeshBuilder("STRUCTURE_shell")
        concrete = self.materials["concrete"]
        tiers = self.spec["tiers"]
        for lower, upper in zip(tiers, tiers[1:]):
            count = self.rows_of_tier(lower["id"])
            top_offset = lower["offset"] + (count - 0.5) * lower["rowDepth"]
            top = lower["height"] + (count - 1) * lower["rise"]
            front = upper["offset"] - upper["rowDepth"] / 2
            walkway = min(front, top_offset + 1.6)
            self.strip(mesh, 0, 360, (top_offset, top), (walkway, top), concrete, UP, spacing=4)
            self.strip(mesh, 0, 360, (walkway, top), (walkway, upper["height"] - 2.8), concrete, spacing=4)
            self.strip(mesh, 0, 360, (front, upper["height"] - 2.8), (front, upper["height"]), concrete, spacing=4)
        last = tiers[-1]
        count = self.rows_of_tier(last["id"])
        rim = last["offset"] + (count - 0.5) * last["rowDepth"]
        top = last["height"] + (count - 1) * last["rise"]
        outer = rim + 2.0
        self.strip(mesh, 0, 360, (rim, top), (outer, top), concrete, UP, spacing=4)
        self.strip(mesh, 0, 360, (outer, top), (outer, top + 2.2), concrete, spacing=4)
        for degrees in range(0, 360, 6):
            x, z = ring_point(self.footprint, degrees, outer + 2.5)
            inner = ring_point(self.footprint, degrees, outer)
            mesh.beam((x, 0, z), (x, top - 2, z), 1.2, concrete)
            mesh.beam((x, top - 2, z), (inner[0], top + 1, inner[1]), 0.8, concrete)
        return mesh.build()

    def boards(self):
        """One LED ribbon per stand and tier, on the edge in front of it."""
        objects = []
        on_sale = {sector["stand"] for sector in self.spec["sectors"]}
        for stand in self.spec["stands"]:
            if stand["id"] not in on_sale:
                continue
            for tier in self.spec["tiers"]:
                mesh = MeshBuilder(f"LED_{stand['id']}_{tier['id']}")
                offset = tier["offset"] - tier["rowDepth"] / 2 - 0.2
                low, high = BOARDS[tier["id"]]
                start, end = stand["from"] + 0.6, stand["to"] - 0.6
                length = arc_points(self.footprint, start, end, offset, ROW_SPACING)[-1][2]
                self.strip(
                    mesh, start, end, (offset, tier["height"] + low), (offset, tier["height"] + high),
                    self.materials["led"], None, {"scale": length, "v0": 0.0, "v1": 1.0},
                )
                objects.append(mesh.build())
        return objects

    def ground(self):
        mesh = MeshBuilder("STRUCTURE_ground")
        outer = 75
        self.strip(mesh, 0, 360, (-0.4, 0), (outer, 0), self.materials["ground"], UP, spacing=8)
        rings = [-0.4, -8, -16, -26, -38, -48]
        for near, far in zip(rings, rings[1:]):
            self.strip(mesh, 0, 360, (near, 0), (far, 0), self.materials["ground"], UP, spacing=7)
        for near, far in zip((-48, -52), (-52, -53.9)):
            self.strip(mesh, 0, 360, (near, 0), (far, 0), self.materials["ground"], UP, spacing=4)
        return mesh.build()

    def field(self):
        """The covered pitch where the standing audience goes, inside a barrier."""
        field = self.spec["field"]
        mesh = MeshBuilder("STRUCTURE_field")
        turf, steel = self.materials["field"], self.materials["steel"]
        rx, rz = field["radiusX"], field["radiusZ"]
        # A grid rather than one polygon, so the baked light can vary across it.
        rings, spokes = 18, 120
        for ring in range(rings):
            for spoke in range(spokes):
                corners = []
                for r, s in ((ring, spoke), (ring + 1, spoke), (ring + 1, spoke + 1), (ring, spoke + 1)):
                    angle = 2 * math.pi * s / spokes
                    radius = r / rings
                    corners.append((math.cos(angle) * rx * radius, 0.08, math.sin(angle) * rz * radius))
                if ring == 0:
                    corners = corners[:3]
                mesh.face(corners, turf, UP, strip="turf")
        posts = 150
        rail = [
            (math.cos(2 * math.pi * i / posts) * rx, math.sin(2 * math.pi * i / posts) * rz)
            for i in range(posts + 1)
        ]
        for i in range(posts):
            a, b = rail[i], rail[i + 1]
            mesh.beam((a[0], 1.1, a[1]), (b[0], 1.1, b[1]), 0.18, steel)
            mesh.beam((a[0], 0, a[1]), (a[0], 1.1, a[1]), 0.14, steel)
        return mesh.build()

    def towers(self):
        """Delay towers of a concert: the speakers and lights that stand in the field."""
        mesh = MeshBuilder("STRUCTURE_towers")
        steel, dark = self.materials["steel"], self.materials["speaker"]
        for tower in self.spec["lightTowers"]:
            x, z, height = tower["x"], tower["z"], tower["height"]
            corners = [(x - 1, z - 1), (x + 1, z - 1), (x + 1, z + 1), (x - 1, z + 1)]
            for cx, cz in corners:
                mesh.beam((cx, 0, cz), (cx, height, cz), 0.18, steel)
            for level in range(2, int(height) + 1, 2):
                for i, (cx, cz) in enumerate(corners):
                    nx, nz = corners[(i + 1) % 4]
                    mesh.beam((cx, level, cz), (nx, level, nz), 0.1, steel)
                    mesh.beam((cx, level - 2, cz), (nx, level, nz), 0.08, steel)
            mesh.box((x, height + 0.9, z), (2.4, 1.8, 2.4), dark)
        # Front of house: the mixing tent in the middle of the field.
        mesh.box((18, 1.6, 0), (6, 3.2, 8), dark)
        mesh.box((18, 3.5, 0), (7, 0.3, 9), steel)
        return mesh.build()

    def stage(self):
        stage = self.spec["stage"]
        x, width, depth, height = stage["x"], stage["width"], stage["depth"], stage["height"]
        deck = MeshBuilder("STAGE_deck")
        floor, steel = self.materials["stage"], self.materials["steel"]
        deck.box((x, height / 2, 0), (width, height, depth), floor)
        front = x + width / 2
        runway = stage["runwayLength"]
        deck.box((front + runway / 2, height / 2 - 0.2, 0), (runway, height - 0.4, 4), floor)
        end = front + runway + 4
        circle = [
            (end + math.cos(2 * math.pi * i / 24) * 5, height - 0.4, math.sin(2 * math.pi * i / 24) * 5)
            for i in range(24)
        ]
        deck.face(circle, floor, UP)
        for i in range(24):
            a, b = circle[i], circle[(i + 1) % 24]
            facing = (a[0] - end, 0, a[2])
            deck.face([(a[0], 0, a[2]), (b[0], 0, b[2]), b, a], floor, facing)

        roof = MeshBuilder("ROOF_stage")
        top = self.spec["roof"]["height"]
        xs = (x - width / 2 + 0.5, x + width / 2 - 0.5)
        zs = (-depth / 2 - 1, depth / 2 + 1)
        for cx in xs:
            for cz in zs:
                for dx, dz in ((-0.6, -0.6), (0.6, -0.6), (0.6, 0.6), (-0.6, 0.6)):
                    roof.beam((cx + dx, 0, cz + dz), (cx + dx, top, cz + dz), 0.22, steel)
                for level in range(2, int(top), 2):
                    roof.beam((cx - 0.6, level - 2, cz - 0.6), (cx + 0.6, level, cz - 0.6), 0.1, steel)
                    roof.beam((cx - 0.6, level - 2, cz + 0.6), (cx + 0.6, level, cz + 0.6), 0.1, steel)
        for level in (top - 1.6, top):
            for cz in zs:
                roof.beam((xs[0], level, cz), (xs[1], level, cz), 0.35, steel)
            for cx in (xs[0], (xs[0] + xs[1]) / 2, xs[1]):
                roof.beam((cx, level, zs[0]), (cx, level, zs[1]), 0.35, steel)
        steps = 18
        for i in range(steps):
            z0 = zs[0] + (zs[1] - zs[0]) * i / steps
            z1 = zs[0] + (zs[1] - zs[0]) * (i + 1) / steps
            for cx in xs:
                roof.beam((cx, top - 1.6, z0), (cx, top, z1), 0.16, steel)
        roof.box(((xs[0] + xs[1]) / 2, top + 0.4, 0), (width, 0.3, depth + 2), self.materials["speaker"])
        # Line arrays hanging from the front corners.
        for cz in (-depth / 2 + 3, depth / 2 - 3):
            for box in range(8):
                roof.box((front + 0.6, top - 3 - box * 1.1, cz), (1.6, 0.9, 2.6), self.materials["speaker"])

        screens = []
        screen = stage["screen"]

        def panel(name, px, centre_z, half_width, bottom, panel_height):
            mesh = MeshBuilder(name)
            mesh.face(
                [
                    (px, bottom, centre_z + half_width),
                    (px, bottom, centre_z - half_width),
                    (px, bottom + panel_height, centre_z - half_width),
                    (px, bottom + panel_height, centre_z + half_width),
                ],
                self.materials["screen"],
                (1, 0, 0),
                [(0, 0), (1, 0), (1, 1), (0, 1)],
            )
            screens.append(mesh.build())

        panel("SCREEN_main", x - width / 2 + 2, 0, screen["width"] / 2, height + 2, screen["height"])
        panel("SCREEN_left", front - 1, depth / 2 - 4.5, 4, height + 4, 12)
        panel("SCREEN_right", front - 1, -depth / 2 + 4.5, 4, height + 4, 12)
        return [deck.build(), roof.build()], screens


def light_the_show(spec, colors):
    stage = spec["stage"]
    cool = lighting.linear(colors["light"])
    beam = lighting.linear(colors["beam"])
    # Light falls from above: a high soft key, and panels over every stand.
    lighting.sun_light("sky", 62, 35, 0.55, cool)
    for index, (x, z) in enumerate(((95, 0), (10, 80), (10, -80), (-95, 0))):
        energy = 9000 if x < 0 else 26000
        lighting.area_light(f"house_{index}", (x, 75, z), (x * 0.75, 0, z * 0.75), 40, energy, cool)
    # The stage throws its light towards the audience.
    front = stage["x"] + stage["width"] / 2
    for index, z in enumerate((-18, 0, 18)):
        lighting.area_light(f"wash_{index}", (front, 22, z), (front + 45, 0, z * 1.6), 8, 16000, beam)
    lighting.area_light("deck", (stage["x"], 20, 0), (stage["x"], 0, 0), 14, 2500, cool)


def main():
    spec_path, colors_path, out_path = sys.argv[sys.argv.index("--") + 1 :]
    with open(spec_path, encoding="utf-8") as file:
        spec = json.load(file)
    with open(colors_path, encoding="utf-8") as file:
        colors = json.load(file)

    color = {name: lighting.linear(value) for name, value in colors.items()}
    lighting.reset_scene(tuple(c * 6 for c in color["sky"]))
    materials = {
        "concrete": lighting.diffuse("concrete", color["structure"]),
        "stairs": lighting.diffuse("stairs", tuple(min(1, c * 1.5) for c in color["structure"])),
        "seat": lighting.diffuse("seat", tuple(min(1, c * 2.4) for c in color["seat"])),
        "seat_closed": lighting.diffuse("seat_closed", color["seat-closed"]),
        "ground": lighting.diffuse("ground", color["ground"]),
        "field": lighting.diffuse("field", tuple(min(1, c * 2.2) for c in color["field"])),
        "steel": lighting.diffuse("steel", color["steel"]),
        "stage": lighting.diffuse("stage", color["ground"]),
        "speaker": lighting.diffuse("speaker", color["ground"]),
        "led": lighting.emission("led", color["beam"], 1.4),
        "screen": lighting.emission("screen", color["screen"], 5.0),
    }

    stadium = Stadium(spec, materials)
    lit = [stadium.section(sector) for sector in spec["sectors"]]
    lit += [stadium.closed_stands(), stadium.aisles(), stadium.shell(), stadium.ground()]
    lit += [stadium.field(), stadium.towers()]
    stage_meshes, screens = stadium.stage()
    lit += stage_meshes
    glowing = stadium.boards() + screens

    light_the_show(spec, colors)
    lighting.bake_vertex_colors(lit, samples=192)
    for obj in glowing:
        lighting.paint(obj, (1.0, 1.0, 1.0))

    lighting.export_glb(out_path, lit + glowing)
    vertices = sum(len(obj.data.vertices) for obj in lit + glowing)
    print(f"VENUE objects={len(lit + glowing)} vertices={vertices} light={lighting.average_color(lit)}")


main()
