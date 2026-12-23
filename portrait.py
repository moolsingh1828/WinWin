"""Original parametric 3D portrait. Run inside Blender in background mode."""
import bpy, math, sys, json
from mathutils import Vector
from math import sin, cos, pi
from pathlib import Path

config, output = sys.argv[sys.argv.index('--')+1:]
p = json.loads(Path(config).read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = p.get('samples', 8)
scene.cycles.max_bounces = 5
scene.cycles.use_denoising = getattr(bpy.app.build_options, 'openimagedenoise', False)
scene.render.resolution_x = p.get('width', 384)
scene.render.resolution_y = int(scene.render.resolution_x * 1.25)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = output
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Ambient bounce')
scene.world.color = (.23,.22,.29)

def rgb(h):
    return tuple((int(h[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)

def material(name, color, rough=.46, sub=0, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes.get('Principled BSDF')
    for k,v in [('Base Color',rgb(color)),('Roughness',rough),('Metallic',metal),
                ('Subsurface Weight',sub),('Subsurface Scale',.045),
                ('Emission Color',rgb(color)),('Emission Strength',glow)]:
        n.inputs[k].default_value = v
    return m

def ball(name, loc, scale, mat, rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(mat)
    for f in o.data.polygons:
        f.use_smooth=True
    return o

def line(name, points, radius, mat):
    data = bpy.data.curves.new(name,'CURVE')
    data.dimensions='3D'
    data.bevel_depth=radius
    data.bevel_resolution=4
    data.use_fill_caps=True
    curve=data.splines.new('BEZIER')
    curve.bezier_points.add(len(points)-1)
    for a,co in zip(curve.bezier_points,points):
        a.co=co[:3]
        a.radius=co[3] if len(co)==4 else 1
        a.handle_left_type=a.handle_right_type='AUTO'
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    data.materials.append(mat)

skin=material('Peach · subsurface',p.get('skin','CF8050'),.49,.18)
hair=material('Sculpted locks',p.get('hair','492337'),.36)
cloth=material('Brushed cotton',p.get('coat','147E84'),.68)
iris=material('Iris',p.get('iris','487F75'),.18)
cream=material('Ivory','FFF3D7')
white=material('Sclera','FFFAEF',.22)
ink=material('Lashes','201324',.45)
pupil=material('Glossy pupil','110F1C',.11)
shine=material('Catchlight','FFFFFF',.12,glow=2)
lip=material('Smile','632B2F')
rose=material('Warm accents','B7503C',.55,.1)
gold=material('Amber trim','FFA42A',.34,.18,.16)
brass=material('Metal clasps','DCA34F',.26,0,.68)
mood=p.get('mood','Joy')
surprise=mood=='Wonder'
worry=mood=='Concern'
joy=mood=='Joy'
# Broad upper face and a tapered jaw.
head=ball('Head',(0,0,3),(1.04,.91,1.14),skin)
for v in head.data.vertices:
    z=v.co.z
    v.co.x*=1+min(z,0)*.19
    if z<0: v.co.y+=z*.16
ball('Neck',(0,0,1.84),(.36,.36,.62),skin)
ball('Jacket',(0,.08,.57),(.99,.64,1.05),cloth)
ball('Hood',(0,.22,1.49),(1.02,.7,.51),cloth)
for s in (-1,1):
    ball('Sleeve',(.86*s,.02,.68),(.43,.5,.79),cloth,(0,-s*.23,0))
    ball('Folded collar',(.44*s,-.29,1.39),(.63,.39,.29),cloth,(0,-s*.41,0))
    line('Seam',[(.09*s,-.62,1.24),(.51*s,-.664,1.41),(.87*s,-.48,1.61)],.018,gold)
    ball('Eyelet',(.32*s,-.673,1.34),(.08,.033,.08),brass)
    line('Drawstring',[(.32*s,-.708,1.34),(.30*s,-.74,1.12),(.33*s,-.67,.81+s*.08)],.029,cream)
    ball('Cord end',(.33*s,-.67,.8+s*.08),(.044,.042,.09),brass)
    ball('Ear',(s*.995,-.01,2.81),(.235,.17,.316),skin)
    ball('Ear inner',(s*1.06,-.157,2.81),(.104,.038,.169),rose)
    x=.405*s
    h=.337 if surprise else .297
    ball('Eye',(x,-.792,3.01),(.284,.186,h),white)
    ball('Limbal ring',(x-.026*s,-.95,3.016),(.18,.067,.213),ink)
    ball('Iris',(x-.026*s,-.966,3.012),(.17,.066,.20),iris)
    ball('Pupil',(x-.027*s,-1.008,3.038),(.12,.042,.144),pupil)
    ball('Glint',(x-.026*s-.052,-1.049,3.109),(.044,.016,.044),shine)
    ball('Glint small',(x-.026*s+.069,-1.041,2.974),(.018,.012,.018),shine)
    line('Lid',[(s*.126,-.891,3.008,.12),(s*.23,-.899,3.01+h*.78,.84),(s*.435,-.82,3.01+h,1),(s*.633,-.743,3.01+h*.61,.92),(s*.71,-.69,3.055,.1)],.032,ink)
    brow=3.45+(.08 if surprise else 0)+(.06 if s==1 and joy else 0)
    line('Brow',[(s*.191,-.867,brow+(.09 if worry else -.047),.42),(s*.389,-.803,brow+.03),(s*.591,-.699,brow-.01,.76),(s*.73,-.57,brow-.084,.09)],.063,hair)
    for xx,zz in [(.44,2.604),(.53,2.658),(.593,2.571)]:
        z=(zz-3)/1.14
        yy=-.91*(max(.01,1-z*z-(xx/(1.04*(1+.19*z)))**2)**.5-z*.16)
        ball('Freckle',(s*xx,yy,zz),(.022,.014,.019),rose)
ball('Nose',(0,-.918,2.723),(.133,.121,.106),skin)
if surprise:
    ball('Gasp',(0,-.865,2.423),(.098,.053,.123),lip)
else:
    mid=2.347 if joy else 2.447
    corner=2.49 if joy else 2.39 if worry else 2.45
    line('Smile',[(-.31,-.838,corner,.25),(-.18,-.874,(mid+corner)/2-.02), (0,-.876,mid),(.18,-.874,(mid+corner)/2-.02),(.31,-.838,corner,.25)],.025,lip)
ball('Hair cap',(0,.22,3.55),(1.115,.96,.84),hair)
for s in (-1,1):
    ball('Temple',(s*.914,.017,3.424),(.202,.55,.541),hair,(0,s*.16,0))
for i,(x,z,w,a) in enumerate([(-.81,3.82,.55,-.78),(-.44,4.04,.70,-.48),(.02,4.124,.73,-.26),(.48,4.067,.63,.13),(.866,3.84,.43,.57)]):
    ball('Swept curl',(x,-.495+.054*i,z),(w,.47,.354),hair,(0,a,.06))
if p.get('cut')=='Buns':
    for s in [-1,1]: ball('Bun',(s*.98,.26,4.037),(.49,.49,.52),hair)
elif p.get('cut')=='Bob':
    for s in [-1,1]: ball('Bob',(s*.91,.34,3.04),(.37,.63,.92),hair,(0,-s*.15,0))
if p.get('accessory','Headphones')=='Headphones':
    line('Headband',[(-1.18,0,2.94),(-1.19,.1,3.76),(0,.1,4.499),(1.19,.1,3.76),(1.18,0,2.94)],.079,gold)
    for s in (-1,1):
        ball('Ear pad',(s*1.134,-.031,2.87),(.164,.411,.451),ink)
        ball('Cup',(s*1.264,-.032,2.87),(.168,.36,.403),gold)
        ball('Badge',(s*1.399,-.032,2.87),(.054,.23,.257),cream)
def aim(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,color,energy,size):
    bpy.ops.object.light_add(type='AREA',location=pos)
    o=bpy.context.object
    o.name=name
    o.data.color=color
    o.data.energy=energy
    o.data.shape='DISK'
    o.data.size=size
    aim(o,(0,0,2.72))
cozy=p.get('lighting')=='Cozy'
light('Softbox',(-3.5,-4.8,6.6),(1,.65 if cozy else .76,.49 if cozy else .61),620,4.1)
light('Bounce',(3,-4.5,2.9),(.54,.74,1),250,4)
light('Edge',(2.2,1.9,5.4),(1,.44,.15),980,2)
light('Kicker',(-3,2,3),(.45,.75,1),440,2.5)
wall=material('Background','472740' if cozy else '145665')
ball('Backdrop',(0,6,3),(18,.5,13),wall)
bulb=material('Practical','FFBB57',glow=6)
for i in range(23):
    ball('Lantern',((i%2*2-1)*(1.43+(i*47%19)/7),3.4+i%3*.41,.3+(i*37%52)/8),(.052+.034*(i%4),)*3,bulb)
yaw=math.radians(p.get('yaw',14))
bpy.ops.object.camera_add(location=(sin(yaw)*10,-cos(yaw)*10,3.19))
scene.camera=cam=bpy.context.object
aim(cam,(0,0,2.63))
cam.data.lens=77
cam.data.dof.use_dof=True
cam.data.dof.focus_distance=9.05
cam.data.dof.aperture_fstop=.42
bpy.ops.render.render(write_still=True)
