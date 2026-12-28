// The choices on the Graphics page. Each setting: key, name, then its choices from lightest to best with the value the game uses.
export const GRAPHICS = [
  ['sharp', 'Picture sharpness', [['Low', .7], ['Medium', 1], ['High', 1.5], ['Full', 2]]],             // dots drawn per screen point
  ['shadows', 'Shadows', [['Off', 0], ['Low', 1024], ['Medium', 2048], ['High', 4096]]],                 // size of the shadow picture
  ['textures', 'Textures', [['Low', 4], ['Medium', 2], ['High', 1]]],                                    // how much each picture is shrunk
  ['depth', 'Depth in walls and potholes', [['Off', 0], ['On', 1]]],                                     // parallax
  ['contact', 'Ambient shading', [['Off', false], ['On', true]]],                                        // darker corners and gaps
  ['screen', 'Reflections', [['Off', 0], ['Low', 14], ['High', 26]]],                                    // steps each reflected ray takes
  ['mirror', 'Water reflections', [['Off', 0], ['Low', .2], ['High', .4]]],                              // size next to the main picture
  ['fog', 'Fog and air light', [['Off', 0], ['Low', 8], ['High', 16]]],                                  // steps along each line of sight
  ['view', 'View distance', [['Near', 500], ['Medium', 1100], ['Far', 1e9]]],                            // metres
  ['detail', '3D windows and trim', [['Off', 0], ['Near', 60], ['Far', 115]]],                           // metres
  ['glow', 'Glow and light beams', [['Off', false], ['On', true]]],
  ['edges', 'Smooth edges', [['Off', false], ['On', true]]],
  ['life', 'Traffic and people', [['Off', 0], ['Low', .5], ['High', 1]]],                                // how much of each
];
export const PRESETS = {
  speed: ['Fastest', { sharp: 1, shadows: 1, textures: 1, depth: 0, contact: 0, screen: 0, fog: 0, mirror: 0, view: 0, detail: 0, glow: 0, edges: 0, life: 0 }],
  balanced: ['Balanced', { sharp: 1, shadows: 2, textures: 2, depth: 1, contact: 1, screen: 1, fog: 1, mirror: 1, view: 1, detail: 1, glow: 1, edges: 1, life: 1 }],
  best: ['Best looks', { sharp: 2, shadows: 3, textures: 2, depth: 1, contact: 1, screen: 2, fog: 2, mirror: 2, view: 2, detail: 2, glow: 1, edges: 1, life: 2 }],
};
