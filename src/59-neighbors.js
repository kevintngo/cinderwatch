// A cell spans the maximum interaction distance. Edge cells also collect
// outliers that move beyond the initial bounds during this tick.
class UnitGrid {
  constructor(units, size, world) {
    this.size = size;
    this.world = world;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const u of units) {
      const x = Math.floor((world ? u.x : u.s) / size);
      const z = world ? Math.floor(u.z / size) : 0;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, z); bottom = Math.max(bottom, z);
    }
    this.left = left;
    this.top = top;
    this.width = Math.max(1, right - left + 1);
    this.height = Math.max(1, bottom - top + 1);
    this.words = Math.ceil(units.length / 32);
    this.cells = new Uint32Array(this.width * this.height * this.words);
    this.previous = [];
    this.mask = new Uint32Array(this.words);
    this.candidates = [];
    for (let i = 0; i < units.length; i++) this.move(i, units[i]);
  }
  cell(unit) {
    const col = clamp(Math.floor((this.world ? unit.x : unit.s) / this.size) - this.left, 0, this.width - 1);
    const row = this.world ? clamp(Math.floor(unit.z / this.size) - this.top, 0, this.height - 1) : 0;
    return row * this.width + col;
  }
  move(i, unit) {
    const cell = this.cell(unit), old = this.previous[i];
    if (cell === old) return false;
    const word = i >>> 5, bit = 1 << (i & 31);
    if (old !== undefined) this.cells[old * this.words + word] &= ~bit;
    this.cells[cell * this.words + word] |= bit;
    this.previous[i] = cell;
    return true;
  }
  near(unit, after = -1) {
    const cell = this.cell(unit), col = cell % this.width, row = Math.floor(cell / this.width);
    const first = Math.max(0, col - 1), last = Math.min(this.width - 1, col + 1);
    const bottom = Math.min(this.height - 1, row + 1);
    const startWord = (after + 1) >>> 5;
    const mask = this.mask;
    mask.fill(0, startWord);
    for (let z = Math.max(0, row - 1); z <= bottom; z++) {
      for (let x = first; x <= last; x++) {
        const offset = (z * this.width + x) * this.words;
        for (let w = startWord; w < this.words; w++) mask[w] |= this.cells[offset + w];
      }
    }
    // Iterate set bits in simulation order to preserve tied blockers and impulses.
    const found = this.candidates;
    found.length = 0;
    if (startWord < this.words) mask[startWord] &= -1 << ((after + 1) & 31);
    for (let w = startWord; w < this.words; w++) {
      for (let bits = mask[w]; bits; bits &= bits - 1) {
        found.push(w * 32 + 31 - Math.clz32(bits & -bits));
      }
    }
    return found;
  }
}
