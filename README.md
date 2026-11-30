# Hydraulic Ram Pump: Interactive 3D Demo

A single-file 3D animation that shows how a hydraulic ram pump works, made for a high school science fair.

**To run it:** open `index.html` in Chrome, Edge, Firefox or Safari. There's no install or build step. The computer needs internet access, because Three.js is loaded from a CDN.

## What it shows
1. **Acceleration:** water speeds up down the drive pipe and spills out of the waste valve.
2. **Valve slam (water hammer):** the waste valve slams shut and a pressure wave runs back up the pipe.
3. **Delivery:** the pressure spike opens the delivery valve and squeezes the air chamber.
4. **Recoil:** the delivery valve closes, the air pushes water up to the high tank, and the waste valve reopens.

## Controls
- Drag to orbit, scroll to zoom, right-drag to pan
- Bottom dock: play/pause, speed, the four stage buttons, ⚙ Setup, ℹ Info, full screen
- Labels show only on the parts that matter in the current stage. Tick "Label every part" in Setup to see them all
- **Space** plays or pauses · **← / →** steps through the stages · **Esc** goes back to looping · **I** opens info · **S** opens setup · **L** cycles labels (focus / all / none) · **F** goes full screen
- The Setup drawer has sliders for supply drop height, delivery height and supply flow. The output estimate uses
  `delivered flow ≈ supply flow × (drop ÷ lift) × 0.6`
