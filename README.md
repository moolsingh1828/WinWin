# ReelDesk 0.8 · WinWin

Build reusable 3D sets and characters, write scripts and render vertical stills locally on CPU.

<img src="scene.webp" width="272" alt="Two characters in a classroom set with a chalkboard, plant and lamp">

<img src="figure.webp" alt="Full-body character with a varsity jacket and headphones" width="320"> <img src="portrait.webp" alt="Portrait with a teal hoodie and amber headphones" width="320">

## Start on Windows

1. Download this repository using **Code → Download ZIP**, extract it and open the extracted project folder.
2. Install Python 3 and Blender. The still renderer was tested with Blender 4.3.2 on CPU. No pip packages, subscriptions or dedicated graphics card are required.
3. Open a terminal in the folder and run the command below. Keep the window open while using the studio.

```powershell
py StartReelDesk.py
```

Open [the local studio](http://127.0.0.1:8794/) if it does not open automatically. On macOS or Linux run `python3 StartReelDesk.py`. If the launcher cannot detect Blender, set the BLENDER_PATH environment variable to its executable before starting the launcher.

## Compose a scene

1. The launcher opens **Scene studio** on a classroom example with two sample characters. **Duplicate** preserves the setup as a new editable copy. **Empty scene** starts without cast or movable props. Give each scene a name so you can return to it in the scene selector.
2. Choose Classroom, Bedroom, Office or Street. Each has built-in furniture or architectural details. Choose Day or Night and add up to eight movable plants, lamps, benches or bookshelves. Numbers on the floor plan identify cast members, letters identify props.
3. Add up to four profiles from **Characters & voices**. Use **Characters in 3D** to design them first. Uploaded pictures remain 2D artwork. A scene stores a copy of each character's 3D controls. **Refresh look** updates that copy from the library while keeping its expression, orientation, size and placement.
4. Set position, depth, scale, expression and turn angle for each actor. **Space cast evenly** resets camera and placement for a group shot. Use a shorter lens for a wider view. The floor plan is a guide and does not test collisions, occlusion or cropping.
5. Click **Render scene still**. Draft is 288 × 512, Fine is 540 × 960. The preview shows a reference or the last render until a new one finishes. A scene keeps only its latest render. Download a PNG or duplicate the setup before experimenting. **Download Blender set** creates a separate editable .blend file using the current controls.
6. Choose **Add to backgrounds** to publish a current still to your local library. The studio displays its script tag. A set rendered without characters supports speaker artwork on top. A set with characters keeps its complete still composition, with captions and no additional puppet. Publishing again creates a separate background. Deleting the scene leaves published backgrounds intact.

The 3D editor produces stills and static Blender scenes. The episode editor remains a separate storyboard. It does not automatically animate characters or re-render a 3D scene when the speaker changes.

## Create a character

- Open **Characters in 3D**. The sample works before you create your own cast.
- Choose Full body or Portrait, then set age proportions, build, clothing, accessory, expression, colors, lighting and character angle. Profiles saved before 0.6 open in Portrait. New profiles start in Full body. Start in Draft.
- Click **Render still** for a CPU render. The previous image stays visible until the new one finishes. Rendering can take several minutes.
- Create a character in **Characters & voices**, then select that profile in **Characters in 3D** to save independent settings. Each profile keeps its most recent full-body image and portrait separately. New renders also go into **Saved stills** with their original settings.
- **Use as master image** requires confirmation. The full portrait includes the backdrop. Expression-specific uploads take priority over the master in storyboards.
- **Export style JSON** records the art direction and current settings. Use **Import style** to reuse settings across profiles. A style file contains controls and the art brief, excluding the character name, recordings and images. The renderer uses the controls, not arbitrary natural-language prompts.

## Face design and reusable expressions

1. Select your character in **Characters in 3D**. Choose **Portrait** for a close-up. Under **Face details**, set jaw shape, eye size, eyebrow thickness, nose size and freckles.
2. Choose an expression and a viewing angle. The character rotates under fixed lights. Use Front, ¾, Left, Right or Back for repeatable views. Press **Render still** after each change.
3. Under **Saved stills**, click a thumbnail to download its PNG. **Load settings** restores the design controls without rendering again. **Use for Happy** and similar buttons assign the image to a dialogue tag. Select a named character to see these buttons.
4. Use a matching tag in **Episodes**. For example, if you created Ria and a background called Home, assign a Laugh still to Ria and enter this script.

```text
[SCENE 01]
[BACKGROUND: HOME]
[RIA - LAUGH]
Mujhe laga aaj Sunday hai!
```

| Expression | Dialogue tag |
| --- | --- |
| Joy | HAPPY or JOY |
| Wonder | SURPRISED or WONDER |
| Calm | NEUTRAL or CALM |
| Concern | CONCERN |
| Angry | ANGRY |
| Sad | SAD |
| Confused | CONFUSED |
| Laugh | LAUGH |

Expression artwork takes precedence over the master. Removing a still from the gallery leaves assigned images and completed episodes intact. Saved stills use local browser storage. Back up regularly, especially before clearing browser data. Existing 0.6 images enter the gallery when a newer render replaces them.

## Editable Blender export

Choose **Download Blender model** to generate a .blend project locally from the current settings. No still render is required. Open it in Blender to adjust individual meshes, curves, material nodes, lighting or camera. Changes made in Blender stay in that file. The model uses separate static parts and has no armature or automatic lip-sync.

## Storage and scope

Browser data is local to the origin and browser profile. Use **Back up** in your previous version before switching from a local HTML file to the launcher. Restore the JSON from the new page. Restoring replaces this workspace. Keep backups private because they include images and dialogue recordings.

The 3D model is a stylized human figure with sculpted hair, glossy eyes, subsurface skin, warm area lights, rim lighting and depth of field. Age presets change proportions, with gray temple accents for elders. The editor does not convert uploaded images to meshes or animate full 3D bodies. Episodes retain the earlier 2D storyboard, manual dialogue attachments, device voice previews and experimental WebM export. The optional local Ollama integration is for writing scripts. No video renders automatically.

## Development

- ReelDesk.html contains the interface, script parser and browser storage.
- StartReelDesk.py serves only the editor, reference artwork, still renders and editable models on loopback.
- portrait.py builds procedural characters in Blender Cycles.
- locations.py builds the four environments and assembles scene objects, cast, lighting and camera.
- test_studio.py tests input validation, origin checks and render responses.

Run `python -m unittest -v`. Set REELDESK_INTEGRATION=1 to exercise Blender with real character and scene renders and Blender exports. Run `node test_editor.cjs` for the editor logic tests. Node is only needed for these tests.
