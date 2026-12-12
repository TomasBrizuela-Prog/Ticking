"""Materials, lights and the Cycles bake into vertex colors."""

import math

import bpy

from geometry import to_blender


def linear(hex_color):
    """Design token (sRGB hex) to the linear values Blender and glTF work with."""
    value = hex_color.lstrip("#")
    channels = [int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)


def _material(name, shader_type, color, strength=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new(shader_type)
    shader.inputs["Color"].default_value = (*color, 1)
    if strength is not None:
        shader.inputs["Strength"].default_value = strength
    material.node_tree.links.new(shader.outputs[0], output.inputs["Surface"])
    return material


def diffuse(name, color):
    return _material(name, "ShaderNodeBsdfDiffuse", color)


def emission(name, color, strength):
    return _material(name, "ShaderNodeEmission", color, strength)


def reset_scene(sky):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.seed = 7
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (*sky, 1)
    background.inputs["Strength"].default_value = 1.0
    scene.world = world


def _aim(obj, target):
    origin = obj.location
    direction = [to_blender(target)[i] - origin[i] for i in range(3)]
    from mathutils import Vector

    obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()


def area_light(name, position, target, size, energy, color):
    light = bpy.data.lights.new(name, "AREA")
    light.size = size
    light.energy = energy
    light.color = color
    obj = bpy.data.objects.new(name, light)
    obj.location = to_blender(position)
    bpy.context.scene.collection.objects.link(obj)
    _aim(obj, target)
    return obj


def sun_light(name, elevation_degrees, azimuth_degrees, energy, color):
    light = bpy.data.lights.new(name, "SUN")
    light.energy = energy
    light.color = color
    light.angle = math.radians(20)
    obj = bpy.data.objects.new(name, light)
    obj.rotation_euler = (math.radians(90 - elevation_degrees), 0, math.radians(azimuth_degrees))
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bake_vertex_colors(objects, samples):
    """Bakes direct and bounced light into a color attribute of each object."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        attribute = obj.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        obj.data.color_attributes.active_color = attribute
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.bake(type="COMBINED")


def paint(obj, color):
    """Flat vertex color, for surfaces that glow and take no baked light."""
    attribute = obj.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    obj.data.color_attributes.active_color = attribute
    for item in attribute.data:
        item.color = (*color, 1)


def average_color(objects):
    total = [0.0, 0.0, 0.0]
    count = 0
    for obj in objects:
        for item in obj.data.color_attributes.active_color.data:
            for i in range(3):
                total[i] += item.color[i]
            count += 1
    return [round(value / max(count, 1), 4) for value in total]


def export_glb(path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )
