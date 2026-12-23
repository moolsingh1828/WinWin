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

def character(p):
    existing=set(scene.objects)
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
    angry=mood=='Angry'
    sad=mood=='Sad'
    laugh=mood=='Laugh'
    puzzled=mood=='Confused'
    taper={'Round':.06,'Soft':.19,'Tapered':.32}[p.get('jaw','Soft')]
    eye_size={'Compact':.86,'Standard':1,'Large':1.09}[p.get('eyes','Standard')]
    brow_size={'Fine':.038,'Natural':.063,'Bold':.078}[p.get('brows','Natural')]
    nose_size={'Small':.78,'Medium':1,'Wide':1.24}[p.get('nose','Medium')]

    def face_y(x,z):
        t=(z-3)/1.14
        return -.91*((max(0,1-t*t-(x/(1.04*(1+min(0,t)*taper)))**2))**.5-min(0,t)*.16)

    # Broad upper face and a tapered jaw.
    head=ball('Head',(0,0,3),(1.04,.91,1.14),skin)
    for v in head.data.vertices:
        z=v.co.z
        v.co.x*=1+min(z,0)*taper
        if z<0: v.co.y+=z*.16
    # Build the outfit and limbs in a shared coordinate system anchored at the neck.
    age = p.get('age', 'Youth')
    full = p.get('framing') == 'Full body'
    outfit = p.get('outfit', 'Hoodie')
    height, breadth = {'Child': (.78, .86), 'Youth': (1, 1), 'Adult': (1.36, 1.12),
                       'Elder': (1.24, 1.08)}[age]
    breadth *= {'Slim': .87, 'Regular': 1, 'Broad': 1.18}[p.get('build', 'Regular')]
    denim = material('Twill', p.get('trousers', '303552'), .72)
    trim = material('Sneaker trim', p.get('trim', 'F5AC49'), .41)
    before = set(scene.objects)

    def form(name, rows, mat):
        """Smooth a stack of elliptical cross sections, ordered from bottom to top."""
        verts, faces, n = [], [], 24
        for x, y, z, w, d in rows:
            for i in range(n):
                a = 2 * pi * i / n
                verts.append((x + w*cos(a), y + d*sin(a), z))
        for j in range(len(rows)-1):
            for i in range(n):
                l, r = j*n+i, j*n+(i+1)%n
                faces.append((l, r, r+n, l+n))
        faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))])
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        obj.data.materials.append(mat)
        for poly in mesh.polygons:
            poly.use_smooth = True
        sub = obj.modifiers.new('Soft bevels','SUBSURF')
        sub.render_levels = 2
        sub.levels = 1

    form('Sweater', [(0,0,-.57,.82,.53),(0,0,-.49,.94,.6),(0,0,-.28,.99,.65),
                     (0,0,.25,.9,.61),(0,0,1.17,.99,.61),(0,0,1.53,.81,.48),
                     (0,0,1.72,.39,.38)], cloth)
    form('Waist ribbing',[(0,0,z,.89,.58) for z in (-.62,-.61,-.45,-.44)],cloth)
    ball('Hips',(0,0,-.61),(.84,.51,.38),denim)
    if outfit == 'Hoodie':
        ball('Hood',(0,.22,1.49),(1.02,.7,.51),cloth)
    elif outfit == 'Varsity':
        line('Placket',[(0,-.57,-.54),(0,-.633,-.12),(0,-.61,.84),(0,-.49,1.44)],.049,cream)
        for z in (-.23,.16,.55,.94):
            ball('Snap',(.003,-.662,z),(.052,.034,.052),brass)
        ball('Badge',(-.49,-.504,.93),(.175,.055,.194),trim,(0,0,-.26))
        ball('Badge center',(-.49,-.551,.93),(.099,.021,.11),cream,(0,0,-.26))
    else:
        ball('Turtleneck',(0,0,1.61),(.54,.48,.25),cloth)

    for s in (-1,1):
        def side(name,rows,mat):
            form(name,[(s*x,y,z,w,d) for x,y,z,w,d in rows],mat)
        side('Sleeve',[(1.29,-.09,-.63,.20,.21),(1.3,-.07,-.49,.26,.25),
                       (1.25,.025,.29,.29,.28),(1.11,0,.99,.33,.36),
                       (.92,.01,1.36,.34,.35),(.68,0,1.49,.18,.22)],
             cream if outfit=='Varsity' else cloth)
        side('Cuff',[(1.29,-.08,z,.226,.223) for z in (-.69,-.675,-.51,-.50)],cloth)
        ball('Hand',(s*1.29,-.09,-.855),(.199,.205,.301),skin)
        ball('Thumb',(s*1.19,-.24,-.82),(.092,.116,.17),skin,(.25,.29*s,0))
        if outfit == 'Hoodie':
            ball('Folded collar',(.44*s,-.29,1.39),(.63,.39,.29),cloth,(0,-s*.41,0))
            line('Seam',[(.09*s,-.62,1.24),(.51*s,-.664,1.41),(.87*s,-.48,1.61)],.018,trim)
            ball('Eyelet',(.32*s,-.673,1.34),(.08,.033,.08),brass)
            line('Drawstring',[(.32*s,-.708,1.34),(.30*s,-.74,1.12),(.33*s,-.67,.81+s*.08)],.029,cream)
            ball('Cord end',(.33*s,-.67,.8+s*.08),(.044,.042,.09),brass)
        elif outfit == 'Varsity':
            ball('Collar',(.269*s,-.36,1.495),(.36,.19,.122),cream,(0,-s*.58,0))
        side('Trouser leg',[(.54,0,-3.04,.246,.249),(.54,0,-2.91,.28,.26),
                             (.505,-.04,-1.93,.311,.317),(.48,0,-1.69,.344,.39),
                             (.43,0,-.88,.399,.451),(.417,0,-.51,.391,.40)],denim)
        ball('Trainer',(s*.555,-.175,-3.092),(.358,.549,.268),cloth,(0,0,.155*s))
        ball('Toe cap',(s*.596,-.505,-3.133),(.331,.308,.173),trim)
        ball('Sole',(s*.561,-.207,-3.276),(.381,.63,.116),cream,(0,0,.155*s))
        for i in range(3):
            ball('Laces',(s*(.56+.012*i),-.29-.081*i,-2.845-.037*i),(.16,.043,.035),cream)

    root=bpy.data.objects.new('Body proportions',None)
    scene.collection.objects.link(root)
    for obj in set(scene.objects)-before-{root}:
        obj.parent=root
    root.scale=(breadth,1,height)
    root.location.z=1.73*(1-height)
    floor=1.73-5.11*height
    ball('Neck',(0,0,1.84),(.36,.36,.62),skin)
    for s in (-1,1):
        ball('Ear',(s*.995,-.01,2.81),(.235,.17,.316),skin)
        ball('Ear inner',(s*1.06,-.157,2.81),(.104,.038,.169),rose)
        x=.405*s
        if laugh:
            line('Happy lid',[(s*a,face_y(a,b)-.035,b,w) for a,b,w in
                 [(.147,2.98,.25),(.37,3.12,1),(.55,3.08,.95),(.674,3,.16)]],.04,ink)
        else:
            eye_parts=set(scene.objects)
            h=.337 if surprise else .297
            ball('Eye',(x,-.792,3.01),(.284,.186,h),white)
            ball('Limbal ring',(x-.026*s,-.95,3.016),(.18,.067,.213),ink)
            ball('Iris',(x-.026*s,-.966,3.012),(.17,.066,.20),iris)
            ball('Pupil',(x-.027*s,-1.008,3.038),(.12,.042,.144),pupil)
            ball('Glint',(x-.026*s-.052,-1.049,3.109),(.044,.016,.044),shine)
            ball('Glint small',(x-.026*s+.069,-1.041,2.974),(.018,.012,.018),shine)
            line('Lid',[(s*.126,-.891,3.008,.12),(s*.23,-.899,3.01+h*.78,.84),(s*.435,-.82,3.01+h,1),(s*.633,-.743,3.01+h*.61,.92),(s*.71,-.69,3.055,.1)],.032,ink)
            # Scale each complete eye about its center so highlights stay on the cornea.
            group=bpy.data.objects.new('Eye assembly',None)
            scene.collection.objects.link(group)
            center=Vector((x,-.792,3.01))
            group.location=center
            for obj in set(scene.objects)-eye_parts-{group}:
                obj.parent=group
                obj.location-=center
            group.scale=(eye_size,1,eye_size*(.86 if angry else 1))
        rise=(.068 if surprise or laugh else .045 if s==1 and joy else 0)
        if puzzled:
            rise=.095 if s==1 else -.047
        slope=.134 if angry else -.12 if worry or sad else -.05
        base=3.445+rise+(.045 if eye_size>1 else 0)
        arch=[(.18,base-slope*.68-.044,.44),(.38,base+.022,1),
              (.58,base+slope*.55,.77),(.727,base+slope-.05,.1)]
        line('Brow',[(s*a,face_y(a,b)-.026,b,w) for a,b,w in arch],brow_size,hair)
        if p.get('freckles','On')=='On':
            for xx,zz in [(.44,2.604),(.53,2.658),(.593,2.571)]:
                ball('Freckle',(s*xx,face_y(xx,zz),zz),(.022,.014,.019),rose)
    ball('Nose',(0,-.918,2.723),(.133*nose_size,.121*nose_size,.106*nose_size),skin)
    if laugh:
        ball('Open smile',(0,-.884,2.425),(.233,.054,.148),lip)
        ball('Teeth',(0,-.925,2.492),(.179,.024,.043),cream)
        ball('Tongue',(0,-.927,2.354),(.112,.019,.047),rose)
    elif surprise:
        ball('Gasp',(0,-.87,2.423),(.098,.053,.123),lip)
    else:
        mid,corner,width={'Joy':(2.347,2.49,.31),'Sad':(2.49,2.32,.24),
            'Angry':(2.47,2.40,.28),'Confused':(2.42,2.41,.23),
            'Concern':(2.455,2.398,.19),'Calm':(2.418,2.445,.23)}[mood]
        points=[]
        for t in [-1,-.6,0,.6,1]:
            x=width*t
            z=mid+(corner-mid)*t*t+(.055*t if puzzled else 0)
            points.append((x,face_y(x,z)-.012,z,.3 if abs(t)==1 else 1))
        line('Mouth',points,.026,lip)
    ball('Back hair',(0,.456,3.21),(1.012,.578,.94),hair)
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
    if age=='Elder':
        for side in (-1,1):
            ball('Silver temple',(side*.944,-.322,3.254),(.103,.215,.317),cream,(0,side*.18,0))
            line('Smile crease',[(side*.726,-.621,2.942,.1),(side*.785,-.568,2.91,.8),
                                  (side*.812,-.53,2.901,.1)], .012,rose)
    if p.get('accessory')=='Glasses':
        for side in (-1,1):
            ring=[(.411*side+.349*cos(k*pi/16),-1.085,3.004+.345*sin(k*pi/16)) for k in range(33)]
            line('Round frames',ring,.027,brass)
            line('Temple arm',[(.757*side,-1.085,3.065),(1.03*side,-.53,3.1),(1.074*side,0,3.06)],.026,brass)
        line('Bridge',[(-.083,-1.086,3.042),(0,-1.104,3.092),(.083,-1.086,3.042)],.026,brass)

    # Rotate only the character. The cyclorama, lights and camera remain fixed.
    turntable=bpy.data.objects.new('Character turntable',None)
    scene.collection.objects.link(turntable)
    for obj in set(scene.objects)-existing:
        if obj!=turntable and obj.parent is None:
            obj.parent=turntable
    turntable.rotation_euler.z=-math.radians(p.get('yaw',14))

    return turntable, floor, 4.63-floor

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
if 'location' in p:
    import runpy
    build=runpy.run_path(str(Path(__file__).with_name('locations.py')))['build']
    build(scene,p,material,ball,line,aim,character)
else:
    turntable,floor,_=character(p)
    full=p.get('framing')=='Full body'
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
    if full:
        bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,floor))
        bpy.context.object.data.materials.append(wall)
        light('Low fill',(-2,-4,floor+1.3),(.73,.83,1),190,4)
    yaw=0
    bpy.ops.object.camera_add(location=(sin(yaw)*10,-cos(yaw)*10,3.19))
    scene.camera=cam=bpy.context.object
    aim(cam,(0,0,2.63))
    cam.data.lens=77
    cam.data.dof.use_dof=True
    cam.data.dof.focus_distance=9.05 if abs(p.get('yaw',14))<60 else 9.35
    cam.data.dof.aperture_fstop=.42
    if full:
        mid=(4.63+floor)/2
        distance=(4.63-floor)*2.56
        cam.location=(distance*sin(yaw),-distance*cos(yaw),mid+.78)
        aim(cam,(0,0,mid))
        cam.data.dof.focus_distance=distance-.6
        cam.data.dof.aperture_fstop=1.4
if output.endswith('.blend'):
    scene.render.filepath='//character.png'
    bpy.ops.wm.save_as_mainfile(filepath=output,compress=True)
else:
    bpy.ops.render.render(write_still=True)
