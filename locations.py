"""ReelDesk original 3D sets. Units are shared with the character generator."""
from math import radians, sin, cos
import bpy


def build(scene, p, material, ball, line, aim, character):
    scene.render.resolution_y = scene.render.resolution_x * 16 // 9
    place = p['location']
    night = p['time'] == 'Night'
    street = place == 'Street'
    scene.world.color = (.035, .054, .15) if night else (.29,.32,.45)
    wood = material('Honey oak','B86F3E')
    dark = material('Walnut','59373B')
    teal = material('Enamel','176264')
    green = material('Leaves','42975A')
    yellow = material('Ochre','F9B433')
    red = material('Terracotta','D86148')
    navy = material('Midnight','253852')
    ivory = material('Porcelain','FFECC5')
    blue = material('Denim','438ABE')
    glow = material('Practical lights','FFB652',glow=4 if night else 1.3)
    sky = material('Sky','243D82' if night else '85D4FC',glow=.8)
    plaster = material('Plaster',{'Bedroom':'BA8082','Office':'517586',
                                    'Classroom':'8EB8A5','Street':'3D5263'}[place])

    def box(name, xyz, size, mat, radius=.06):
        bpy.ops.mesh.primitive_cube_add(size=1,location=xyz)
        obj=bpy.context.object
        obj.name=name
        for vert in obj.data.vertices:
            for i in range(3):
                vert.co[i]*=size[i]
        obj.data.update()
        obj.data.materials.append(mat)
        if radius:
            bevel=obj.modifiers.new('Soft edges','BEVEL')
            bevel.width=min(radius,min(size)*.43)
            bevel.segments=3
            obj.modifiers.new('Normals','WEIGHTED_NORMAL')
        return obj

    def lamp(name,pos,color,power,size,target):
        bpy.ops.object.light_add(type='AREA', location=pos)
        light=bpy.context.object
        light.name=name
        light.data.shape='DISK'
        light.data.size=size
        light.data.color=color
        light.data.energy=power
        aim(light,target)

    def books(x,y,z):
        for i,mat in enumerate((teal,red,yellow,blue,ivory)):
            h=.77+.12*(i%3)
            bx=x+i*.27
            box('Book',(bx,y,z+h/2),(.244,.56,h),mat,.022)
            box('Spine band',(bx,y-.284,z+.17),(.22,.016,.046),ivory)

    def window(x,z,w,h):
        box('Window surround',(x,5.79,z),(w+.32,.24,h+.31),ivory)
        box('Glass',(x,5.62,z),(w,.11,h),sky)
        for dx in (-w/4,w/4):
            box('Mullion',(x+dx,5.53,z),(.07,.08,h),ivory)
        box('Crossbar',(x,5.52,z+.44),(w,.09,.10),ivory)
        box('Sill',(x,5.48,z-h/2),(w+.6,.55,.16),wood)

    def table(x,y,w):
        box('Table top',(x,y,2.85),(w,1.7,.23),wood,.09)
        for side in (-1,1):
            for d in (-.61,.61):
                box('Table leg',(x+side*(w/2-.25),y+d,1.4),(.17,.18,2.8),dark)
        books(x-w*.4,y,2.97)

    if street:
        box('Road',(0,0,-.2),(65,60,.39),plaster)
        box('Sidewalk',(0,4.8,.14),(52,4,.3),ivory)
        box('Sky',(0,15,8),(70,.2,36),sky)
        for i in range(-4,5):
            x=i*5.3
            h=10+((i+1)%3)*2
            box('Townhouse',(x,9,h/2),(5.28,5,h),[red,teal,wood][i%3])
            box('Cornice',(x,6.38,h),(5.45,.52,.3),ivory)
            for dx in (-1.16,1.16):
                for z in (2.62,7.4):
                    box('Window frame',(x+dx,6.43,z),(1.9,.3,3.45),dark)
                    box('Shop glass',(x+dx,6.23,z),(1.64,.14,3.1),glow if night else sky)
                    box('Shop mullion',(x+dx,6.13,z),(.09,.13,3.1),dark)
            for j in range(9):
                obj=box('Awning',(x+(j-4)*.55,5.81,4.94),(.55,1.5,.24),[ivory,red][j%2])
                obj.rotation_euler.x=.28
        for i in range(-5,6):
            box('Crossing',(i*2,-3.8,.006),(1.13,2.6,.02),ivory)
    else:
        for i in range(-11,12):
            box('Floorboard',(i*1.51,-3,-.105),(1.5,22,.2),wood,.016)
        box('Rear wall',(0,6,7),(42,.3,17),plaster)
        box('Skirting',(0,5.74,.28),(40,.19,.55),ivory)
        window(-6.1,6,4.25,5.7)
        window(6.1,6,4.25,5.7)
        if place=='Classroom':
            box('Chalkboard frame',(0,5.63,6.5),(7.35,.29,4.7),wood,.14)
            box('Board',(0,5.43,6.5),(7,.15,4.38),teal)
            box('Chalk tray',(0,5.17,4.3),(7,.44,.16),wood)
            bpy.ops.object.text_add(location=(0,5.31,7.4),rotation=(radians(90),0,0))
            label=bpy.context.object
            label.data.body='A B C    +    1 2 3'
            label.data.align_x='CENTER'
            label.data.size=.68
            label.data.materials.append(ivory)
            line('Triangle',[(-1,5.31,5.1),(0,5.31,6.68),(1,5.31,5.1),(-1,5.31,5.1)],.022,ivory)
            table(-3.8,3.7,3.6)
            table(3.8,3.7,3.6)
        elif place=='Bedroom':
            window(0,7.2,5,4)
            box('Bed',(0,4,1.04),(7,3.2,1.75),wood,.24)
            box('Quilt',(0,3.9,2.03),(7.14,3.36,.71),blue,.32)
            for x in (-1.72,1.72):
                ball('Pillow',(x,4.73,2.66),(1.4,.76,.48),ivory)
            for i in range(9):
                ball('Fairy light',(i-4,5.12,9+.054*(i-4)**2),(.11,)*3,glow)
        else:
            window(0,7.52,6.4,4.1)
            table(0,3.95,7.4)
            box('Monitor',(0,4.04,4.28),(3,.23,1.84),navy)
            box('Screen',(0,3.91,4.28),(2.78,.04,1.61),blue)
            box('Stand',(0,4,3.21),(.2,.24,.57),dark)
            for j in range(4):
                box('Chart bar',(-.84+.52*j,3.86,3.88+j*.1),(.27,.05,.38+j*.2),ivory)

    for prop in p['props']:
        x,y=prop['x'],prop['depth']
        z=.29 if street and y>=2.8 else 0
        kind=prop['kind']
        if kind=='Plant':
            box('Pot',(x,y,z+.59),(1.14,1.14,1.18),red,.24)
            for i in range(7):
                a=i*2.4
                ball('Leaf',(x+sin(a)*.41,y+cos(a)*.38,z+1.94+i*.09),(.31,.25,1.12),
                     green,(cos(a)*-.55,sin(a)*.55,a))
        elif kind=='Lamp':
            box('Base',(x,y,z+.1),(1.2,1.2,.2),navy)
            box('Post',(x,y,z+2.6),(.16,.16,5.2),dark)
            ball('Lamp',(x,y,z+5.4),(.56,.56,.66),glow)
            lamp('Lantern',(x,y-.5,z+5.4),(1,.46,.14),130,1,(x,y-2,z))
        elif kind=='Bench':
            box('Bench',(x,y,z+1.57),(3.45,1.27,.3),wood)
            for side in (-1,1):
                box('Support',(x+side*1.26,y,z+.75),(.23,1,1.5),dark)
        elif kind=='Bookshelf':
            for k in range(4):
                box('Shelf',(x,y,z+.2+k*1.35),(3.1,.9,.16),wood)
                if k<3: books(x-1.27,y,z+.28+k*1.35)
            for s in (-1,1):
                box('End panel',(x+1.48*s,y,z+2.14),(.16,1,4.28),dark)

    for i, actor in enumerate(p['actors']):
        root, bottom, _ = character(actor['design'])
        root.name='Cast %02d' % (i+1)
        scale=actor['scale']/100
        root.scale=(scale,)*3
        root.location=(actor["x"],actor["depth"],-bottom*scale+(.29 if street and actor["depth"]>=2.8 else 0))

    lamp('Key',(-5,-6,10),(.42,.56,1) if night else (1,.78,.56),
         650 if night else 1550,6,(0,0,4))
    lamp('Fill',(4,-6,5),(1,.57,.26) if night else (.58,.77,1),550 if night else 850,5,(0,0,4))
    lamp('Edge',(3,3,9),(1,.49,.19),1250,3,(0,0,5))
    lamp('Set light',(-2,1,10),(.38,.55,1) if night else (1,.78,.6),270 if night else 900,5,(0,4,4))
    angle=radians(p['angle'])
    distance=25
    bpy.ops.object.camera_add(location=(sin(angle)*distance,-cos(angle)*distance,p['height']))
    cam=bpy.context.object
    scene.camera=cam
    aim(cam,(0,0,4.15))
    cam.data.lens=p['lens']
    cam.data.dof.use_dof=True
    cam.data.dof.focus_distance=(distance**2+(p["height"]-4.15)**2)**.5
    cam.data.dof.aperture_fstop=1.4
