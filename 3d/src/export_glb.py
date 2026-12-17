# Экспорт модели car4.py в glTF (.glb) для three.js: кривые в сетки, краска отдельным материалом «paint»
import sys, os
args = sys.argv[sys.argv.index('--') + 1:]
GLB_OUT = args[0]
sys.argv = ['x', '--', '/tmp/none', 'none']
src = open('/home/claude/car3d/car4.py').read().split('# --- сцена ---')[0]
exec(compile(src, 'car4', 'exec'))
import bpy
for o in list(sc.objects):
    if o.type == 'CURVE':
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.convert(target='MESH')
bpy.ops.object.select_all(action='SELECT'); print('SEL', len(bpy.context.selected_objects), len(sc.objects), [o.type for o in sc.objects][:5])
bpy.ops.export_scene.gltf(filepath=GLB_OUT, export_format='GLB', export_apply=True, export_yup=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10, export_draco_position_quantization=12, export_draco_normal_quantization=8)
print('exported', os.path.getsize(GLB_OUT))
