// A small ranger with asymmetric bangs, a blue tunic and a gold clasp.
export function ranger() {
  const ink: Record<string, number> = {
    "#": 0x201827, b: 0x552933, r: 0xa04733, h: 0xea8650, p: 0xffd5a0, s: 0xd17862,
    e: 0x172239, w: 0xffffff, B: 0x3355a2, d: 0x212d6a, t: 0x58bce1, g: 0xffcf28,
  };
  const lines = [
    "        ######      ",
    "      ##rrrrrr##    ",
    "     #rrhhhhrrrr#   ",
    "    #rhhrrrrrrbbr#  ",
    "    #rrrbrbrbrbbb#  ",
    "    #rrbppbpprrbb#  ",
    "   #bbbpwppppwpbb#  ",
    "   #srbpeppppepbbs# ",
    "   #srpweppppewpbs# ",
    "    #bspppsppppsb#  ",
    "    #bbsppbpppsbb#  ",
    "     #bbssssssbb#   ",
    "     ###ddppdd###   ",
    "    #ttttBBBBBttt#  ",
    "   #tBB#BBggBd#tBB# ",
    "   #BBd#BBggBd#BBd# ",
    "   #ddd#BBBBBd#ddd# ",
    "   #pp#ddddddd#sps# ",
    "   #sp#bbbbbbb#ssp# ",
    "    ##brbbbbbbb###  ",
    "      #ddd##ddd#    ",
    "      #BBd##BBd#    ",
    "      #bb#  #bb#    ",
    "     #rrb#  #rrb#   ",
    "     #####  #####   "
  ];
  const width = 22, height = 29, data = new Uint8ClampedArray(width * height * 4);
  lines.forEach((line, y) => Array.from(line).forEach((char, x) => {
    if (ink[char]) data.set([ink[char] >> 16, ink[char] >> 8 & 255, ink[char] & 255, 255], ((y + 2) * width + x) * 4);
  }));
  return { width, height, data };
}
