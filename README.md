# ReelDesk · WinWin

A local cartoon production workspace for original cast design, scripts, voices and still portraits.

![Original Blender Cycles portrait of a smiling character in a teal hoodie with amber headphones](portrait.webp)

## Start on Windows

1. Download this repository using **Code → Download ZIP**, extract it and open the extracted project folder.
2. Install Python 3 and Blender. The still renderer was tested with Blender 4.3.2 on CPU. No pip packages, subscriptions or dedicated graphics card are required.
3. Open a terminal in the folder and run the command below. Keep the window open while using the studio.

```powershell
py StartReelDesk.py
```

Open [the local studio](http://127.0.0.1:8794/) if it does not open automatically. On macOS or Linux run `python3 StartReelDesk.py`. If the launcher cannot detect Blender, set the BLENDER_PATH environment variable to its executable before starting the launcher.

## First portrait

- Open **3D studio**. The sample works before you create your own cast.
- Choose a silhouette, expression, accessory, materials, lighting and camera angle. Start in Draft.
- Click **Render still** for a CPU render. The previous image stays visible until the new one finishes. Rendering can take several minutes.
- Create a character in **Characters & voices**, then select that profile in **3D studio** to save independent settings. Use **Save image** before rendering another version if you need to keep both files.
- **Use as master image** requires confirmation. The full portrait includes the backdrop. Expression-specific uploads take priority over the master in storyboards.
- **Export style JSON** records the art direction and current settings. The renderer uses the controls, not arbitrary natural-language prompts.

## Storage and scope

Browser data is local to the origin and browser profile. Use **Back up** in your previous version before switching from a local HTML file to the launcher. Restore the JSON from the new page. Restoring replaces this workspace. Keep backups private because they include images and dialogue recordings.

The 3D model is a stylized human bust with sculpted hair, glossy eyes, subsurface skin, warm area lights, rim lighting and depth of field. The editor does not convert uploaded images to meshes or animate full 3D bodies. Episodes retain the earlier 2D storyboard, manual dialogue attachments, device voice previews and experimental WebM export. The optional local Ollama integration is for writing scripts. No video renders automatically.

## Development

- ReelDesk.html contains the interface, script parser and browser storage.
- StartReelDesk.py serves only the editor, reference artwork and bounded still requests on loopback.
- portrait.py builds the procedural portrait in Blender Cycles.
- test_studio.py tests input validation, origin checks and render responses.

Run `python -m unittest -v`. Set REELDESK_INTEGRATION=1 to exercise Blender with a real still render.
