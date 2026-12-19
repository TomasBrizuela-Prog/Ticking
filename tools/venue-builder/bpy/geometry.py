"""Stadium formulas and mesh building.

Everything here works in the coordinates of the venue spec (x along the pitch, y up, z across)
and converts to Blender's z-up only when a mesh is created. The ring formulas mirror
frontend/src/app/core/venue/stadium-geometry.ts: change both together.
"""

import math

import bpy


def ring_point(footprint, degrees, offset):
    """Point of the superellipse whose radii are the footprint's grown by `offset`."""
    radians = math.radians(degrees)
    power = 2 / footprint["exponent"]

    def shape(value):
        return math.copysign(abs(value) ** power, value)

    return (
        (footprint["radiusX"] + offset) * shape(math.cos(radians)),
        (footprint["radiusZ"] + offset) * shape(math.sin(radians)),
    )


def arc_points(footprint, start, end, offset, spacing):
    """(x, z, distance along the arc) every `spacing` metres or less."""
    probe = [ring_point(footprint, start + (end - start) * i / 24, offset) for i in range(25)]
    length = sum(math.dist(probe[i], probe[i + 1]) for i in range(24))
    steps = max(2, math.ceil(length / spacing))
    points = []
    travelled = 0.0
    previous = None
    for step in range(steps + 1):
        point = ring_point(footprint, start + (end - start) * step / steps, offset)
        if previous:
            travelled += math.dist(previous, point)
        previous = point
        points.append((point[0], point[1], travelled))
    return points


def to_blender(point):
    x, y, z = point
    return (x, -z, y)


class MeshBuilder:
    """Collects faces per material and turns them into one Blender object."""

    def __init__(self, name):
        self.name = name
        self.vertices = []
        self.faces = []
        self.uvs = []
        self.materials = []
        self.face_materials = []
        self.shared = {}

    def _vertex(self, point, strip):
        """Vertices are shared inside a strip only, so different surfaces keep hard edges."""
        key = (strip, round(point[0], 4), round(point[1], 4), round(point[2], 4))
        index = self.shared.get(key)
        if index is None:
            index = len(self.vertices)
            self.vertices.append(to_blender(point))
            self.shared[key] = index
        return index

    def face(self, points, material, facing, uvs=None, strip=None):
        """A polygon whose front looks towards `facing`."""
        points = list(points)
        uvs = list(uvs) if uvs else [(0.0, 0.0)] * len(points)
        if _dot(_normal(points), facing) < 0:
            points.reverse()
            uvs.reverse()
        if material not in self.materials:
            self.materials.append(material)
        strip = strip if strip is not None else len(self.faces)
        self.faces.append([self._vertex(point, strip) for point in points])
        self.uvs.append(uvs)
        self.face_materials.append(self.materials.index(material))

    def box(self, centre, size, material):
        cx, cy, cz = centre
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        for axis, sign in ((0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)):
            facing = [0, 0, 0]
            facing[axis] = sign
            others = [i for i in range(3) if i != axis]
            corners = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                point = [cx, cy, cz]
                point[axis] += sign * (hx, hy, hz)[axis]
                point[others[0]] += a * (hx, hy, hz)[others[0]]
                point[others[1]] += b * (hx, hy, hz)[others[1]]
                corners.append(tuple(point))
            self.face(corners, material, tuple(facing))

    def beam(self, start, end, thickness, material):
        """A square bar between two points."""
        direction = _unit(_sub(end, start))
        helper = (0, 1, 0) if abs(direction[1]) < 0.9 else (1, 0, 0)
        side = _unit(_cross(direction, helper))
        up = _cross(side, direction)
        half = thickness / 2
        offsets = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        ring = [
            tuple(side[i] * a * half + up[i] * b * half for i in range(3)) for a, b in offsets
        ]
        for k in range(4):
            first, second = ring[k], ring[(k + 1) % 4]
            facing = tuple(first[i] + second[i] for i in range(3))
            self.face(
                [
                    tuple(start[i] + first[i] for i in range(3)),
                    tuple(end[i] + first[i] for i in range(3)),
                    tuple(end[i] + second[i] for i in range(3)),
                    tuple(start[i] + second[i] for i in range(3)),
                ],
                material,
                facing,
            )

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        for material in self.materials:
            mesh.materials.append(material)
        layer = mesh.uv_layers.new(name="UVMap")
        for polygon, uvs, material_index in zip(mesh.polygons, self.uvs, self.face_materials):
            polygon.material_index = material_index
            for loop_index, uv in zip(polygon.loop_indices, uvs):
                layer.data[loop_index].uv = uv
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


def _sub(a, b):
    return tuple(a[i] - b[i] for i in range(3))


def _dot(a, b):
    return sum(a[i] * b[i] for i in range(3))


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _unit(a):
    length = math.sqrt(_dot(a, a)) or 1.0
    return tuple(value / length for value in a)


def _normal(points):
    """Newell's method: works for any planar polygon."""
    total = [0.0, 0.0, 0.0]
    for i, a in enumerate(points):
        b = points[(i + 1) % len(points)]
        total[0] += (a[1] - b[1]) * (a[2] + b[2])
        total[1] += (a[2] - b[2]) * (a[0] + b[0])
        total[2] += (a[0] - b[0]) * (a[1] + b[1])
    return tuple(total)
