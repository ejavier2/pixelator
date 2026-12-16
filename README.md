# Pixelator

Pixelate images and adjust brightness, contrast, saturation, hue, warmth, tint, blur and color levels. Runs entirely in your browser with WebGL; images never leave your device.

Install it on your phone or PC from https://ejavier2.github.io/pixelator/ ("Install app" / "Add to Home Screen").

## Sprite Studio (Sprites tab)

Generate 2D game sprites of any character, monster or animal from a prompt, in side view, 3/4 RPG, top-down or isometric, with 1–8 directions and any number of frames.

- **Free on your own PC (default):** run `local-ai/Install.bat` once on Windows. It downloads stable-diffusion.cpp (Vulkan build, so it works on AMD, NVIDIA and Intel GPUs, including handhelds like the ROG Ally) and FLUX.2 klein 4B (Apache 2.0), about 8 GB, and puts a **Start Sprite AI** shortcut on the desktop. Open it, then pick **My PC** in Sprites > AI provider. Expect roughly 1–2 minutes per image on an integrated GPU.
- **Or a cloud key:** Google Gemini or OpenAI, paid per image. The key is stored only in your browser and sent only to that provider. The app shows an estimated cost before each generation.
- Consistency: every direction is generated from the same base sprite as reference, one sheet per direction, and left-facing directions can be mirrored.
- On-device cleanup: background removal, frame detection, true pixel grid, a palette locked across all frames (or PICO-8, Sweetie 16, Endesga 32, Game Boy), feet aligned on one baseline, optional outline, plus automatic checks that flag bad rows.
- Export: PNG sheet, Aseprite/Phaser JSON, Godot 4 SpriteFrames (.tres), GIF, or single frames. Characters can be saved to a local library.
- No key? Upload a base sprite and import sheets made in any other tool to clean them up.
