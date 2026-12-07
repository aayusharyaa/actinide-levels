/*
 * "Level diagram" tab: a Grotrian-type diagram drawn as SVG.
 * Levels are short horizontal bars, grouped into columns by parity and J (or configuration);
 * classified lines connect their two levels. Scroll to zoom the energy axis, drag to pan,
 * click a level to highlight its transitions.
 */

const DIAGRAM_HELP = 'Scroll to zoom the energy axis, drag to pan, click a level to show its transitions.';
const MARGIN = { left: 74, right: 16, top: 34, bottom: 46 };
const PARITY_GAP = 26;   // pixels between the odd and the even columns

app.addTab('diagram', {
  settings: { columnsBy: 'J', showLines: true, showIonizationLimit: true, showTable1: false },
  energyFrom: null,      // visible energy range, cm^-1 (null = fit to the data)
  energyTo: null,
  selectedLevel: null,   // index of the clicked level

  render(container) {
    const settings = this.settings;
    if (this.drawnFor !== app.spectrum.spectrum) {
      this.energyFrom = this.energyTo = this.selectedLevel = null;
      settings.showTable1 = app.levels.length === 0;     // spectra with only Table I data
      this.drawnFor = app.spectrum.spectrum;
    }
    container.innerHTML = '';

    const groupingMenu = createElement('select', {}, [
      ['J', 'columns: parity + J'], ['config', 'columns: parity + configuration'], ['parity', 'columns: parity only'],
    ].map(([value, label]) => `<option value="${value}" ${settings.columnsBy === value ? 'selected' : ''}>${label}</option>`).join(''));
    groupingMenu.onchange = () => { settings.columnsBy = groupingMenu.value; this.draw(); };

    const checkbox = (setting, text, disabled) => {
      const label = createElement('label');
      const box = createElement('input', { type: 'checkbox', checked: settings[setting], disabled: Boolean(disabled) });
      box.onchange = () => { settings[setting] = box.checked; this.draw(); };
      label.append(box, text);
      return label;
    };
    const resetButton = createElement('button', { className: 'button', textContent: 'Reset zoom' });
    resetButton.onclick = () => { this.energyFrom = this.energyTo = null; this.draw(); };
    const saveButton = createElement('button', { className: 'button', textContent: 'Save SVG' });
    saveButton.onclick = () => this.saveSVG();

    const controls = createElement('div', { className: 'controls' });
    controls.append(groupingMenu,
      checkbox('showLines', ` classified lines (${app.lines.length})`, !app.lines.length),
      checkbox('showIonizationLimit', ' ionization limit', !app.spectrum.ionization_limits.length),
      checkbox('showTable1', ' lowest level of each configuration (Table I)', !app.spectrum.lowest_configurations.length),
      app.unitSwitch(() => this.draw()), resetButton, saveButton);

    const frame = createElement('div', { id: 'diagram-frame' }, '<svg id="diagram"></svg>');
    this.infoLine = createElement('div', { className: 'note diagram-info' }, DIAGRAM_HELP);
    container.append(controls, frame, this.infoLine);
    this.svg = frame.querySelector('svg');
    this.addMouseHandlers();
    this.draw();
  },

  // ---------- layout ----------

  columnKey(level) {
    if (this.settings.columnsBy === 'J') {
      if (level.Jvalue == null) return '?';
      return level.Jvalue % 1 ? (2 * level.Jvalue) + '/2' : String(level.Jvalue);
    }
    if (this.settings.columnsBy === 'config') return level.config || '(none)';
    return '';
  },

  // Columns of the diagram: odd parity first, then even; within a parity by J or by lowest energy.
  buildColumns() {
    const items = app.levels.map(level => ({ level, parity: level.parity, key: this.columnKey(level), energy: level.energy }));
    if (this.settings.showTable1) {
      for (const row of app.spectrum.lowest_configurations) {
        const key = this.settings.columnsBy === 'J' ? row.J : this.settings.columnsBy === 'config' ? row.config : '';
        items.push({ table1: row, parity: row.parity, key, energy: row.E_cm });
      }
    }
    const columns = new Map();
    for (const item of items) {
      const id = item.parity + '|' + item.key;
      if (!columns.has(id)) columns.set(id, { parity: item.parity, key: item.key, items: [], lowestEnergy: Infinity });
      const column = columns.get(id);
      column.items.push(item);
      column.lowestEnergy = Math.min(column.lowestEnergy, item.energy);
    }
    const orderWithinParity = column => {
      if (this.settings.columnsBy === 'J') return column.key === '?' ? 999 : numericJ(column.key);
      if (this.settings.columnsBy === 'config') return column.lowestEnergy;
      return 0;
    };
    const parityOrder = column => (column.parity === 'odd' ? 0 : 1);
    return [...columns.values()].sort((a, b) => parityOrder(a) - parityOrder(b) || orderWithinParity(a) - orderWithinParity(b));
  },

  // Default energy range: all levels, plus the ionization limit if it is not far above them
  fitEnergyRange(columns) {
    const energies = columns.flatMap(column => column.items.map(item => item.energy));
    const limits = app.spectrum.ionization_limits.map(limit => limit.ionization_limit_cm);
    let top = Math.max(...energies, 1);
    const nearbyLimits = limits.filter(limit => limit < 1.4 * top);
    if (this.settings.showIonizationLimit && nearbyLimits.length) top = Math.max(top, ...nearbyLimits);
    this.energyFrom = 0;
    this.energyTo = top * 1.04;
  },

  // ---------- drawing ----------

  draw() {
    const svg = this.svg;
    const width = svg.clientWidth || 900, height = svg.clientHeight || 600;
    const columns = this.buildColumns();
    if (this.energyFrom == null) this.fitEnergyRange(columns);

    const plotHeight = height - MARGIN.top - MARGIN.bottom;
    const yOf = energy => MARGIN.top + plotHeight * (1 - (energy - this.energyFrom) / (this.energyTo - this.energyFrom));
    const oddCount = columns.filter(column => column.parity === 'odd').length;
    const columnWidth = (width - MARGIN.left - MARGIN.right - PARITY_GAP) / Math.max(columns.length, 1);
    columns.forEach((column, i) => {
      const gap = column.parity === 'even' && oddCount ? PARITY_GAP : 0;
      column.left = MARGIN.left + i * columnWidth + gap + columnWidth * 0.12;
      column.right = column.left + columnWidth * 0.76;
      column.centre = (column.left + column.right) / 2;
    });
    Object.assign(this, { columns, yOf, width, height });

    svg.innerHTML =
      `<defs><clipPath id="plot-area"><rect x="${MARGIN.left}" y="${MARGIN.top}" width="${width - MARGIN.left - MARGIN.right}" height="${plotHeight}"/></clipPath></defs>` +
      this.drawEnergyAxis() + this.drawColumnLabels() +
      '<g clip-path="url(#plot-area)">' + this.drawIonizationLimits() + this.drawLines() + this.drawLevels() + '</g>';
    this.showInfo();
  },

  drawEnergyAxis() {
    const toUnit = app.energyUnit === 'eV' ? EV_PER_WAVENUMBER : 1;
    const step = niceStep((this.energyTo - this.energyFrom) * toUnit / 8);
    let svg = '';
    for (let tick = Math.ceil(this.energyFrom * toUnit / step) * step; tick <= this.energyTo * toUnit; tick += step) {
      const y = this.yOf(tick / toUnit);
      svg += `<line x1="${MARGIN.left - 5}" x2="${this.width - MARGIN.right}" y1="${y}" y2="${y}" stroke="var(--line)"/>` +
             `<text x="${MARGIN.left - 8}" y="${y + 4}" text-anchor="end" font-size="11">${formatTick(tick, step)}</text>`;
    }
    svg += `<text transform="translate(16,${this.height / 2}) rotate(-90)" text-anchor="middle" font-size="12">Energy (${app.unitLabel()})</text>`;
    return svg;
  },

  drawColumnLabels() {
    const columns = this.columns, byConfiguration = this.settings.columnsBy === 'config';
    const labelEvery = Math.ceil(columns.length / Math.max(1, Math.floor((this.width - MARGIN.left) / 34)));   // avoid overlapping labels
    const labelY = this.height - MARGIN.bottom;
    let svg = '';
    columns.forEach((column, i) => {
      if (!byConfiguration && i % labelEvery) return;
      const text = this.settings.columnsBy === 'parity' ? column.parity : column.key;
      if (byConfiguration) {
        const short = text.length > 22 ? text.slice(0, 21) + '…' : text;
        svg += `<text transform="translate(${column.centre},${labelY + 10}) rotate(35)" font-size="10">${escapeHtml(short)}</text>`;
      } else {
        svg += `<text x="${column.centre}" y="${labelY + 16}" text-anchor="middle" font-size="11">${escapeHtml(text)}</text>`;
      }
    });
    for (const parity of ['odd', 'even']) {
      const group = columns.filter(column => column.parity === parity);
      if (!group.length) continue;
      const x = (group[0].left + group[group.length - 1].right) / 2;
      const suffix = this.settings.columnsBy === 'J' ? ' (columns: J)' : '';
      svg += `<text x="${x}" y="20" text-anchor="middle" font-size="13" font-weight="600" style="fill:var(--${parity})">${parity} parity${suffix}</text>`;
    }
    return svg;
  },

  drawIonizationLimits() {
    if (!this.settings.showIonizationLimit) return '';
    return app.spectrum.ionization_limits.map((limit, i) => {
      const y = this.yOf(limit.ionization_limit_cm);
      const label = `IP ${app.formatEnergy(limit.ionization_limit_cm)} ${escapeHtml(limit.method || '')}`;
      return `<line x1="${MARGIN.left}" x2="${this.width - MARGIN.right}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-dasharray="6 4"/>` +
             `<text x="${this.width - MARGIN.right - 4 - i * 130}" y="${y - 4}" text-anchor="end" font-size="11" style="fill:var(--accent)">${label}</text>`;
    }).join('');
  },

  drawLines() {
    this.columnOfLevel = new Map();
    for (const column of this.columns) {
      for (const item of column.items) if (item.level) this.columnOfLevel.set(item.level.index, column);
    }
    if (!this.settings.showLines) return '';
    let svg = '';
    for (const line of app.lines) {
      if (line.odd_level_index === '' || line.even_level_index === '') continue;
      const a = app.levels[line.odd_level_index], b = app.levels[line.even_level_index];
      const columnA = this.columnOfLevel.get(a.index), columnB = this.columnOfLevel.get(b.index);
      if (!columnA || !columnB) continue;
      const nothingSelected = this.selectedLevel == null;
      const involved = nothingSelected || this.selectedLevel === a.index || this.selectedLevel === b.index;
      const opacity = !involved ? 0.05 : nothingSelected ? 0.35 : 0.9;
      const strokeWidth = involved && !nothingSelected ? 1.6 : 0.8;
      svg += `<line class="transition" data-wavelength="${line.wavelength_nm}" x1="${columnA.centre}" y1="${this.yOf(a.energy)}" x2="${columnB.centre}" y2="${this.yOf(b.energy)}" stroke="var(--accent)" stroke-width="${strokeWidth}" opacity="${opacity}"/>`;
    }
    return svg;
  },

  drawLevels() {
    let svg = '';
    for (const column of this.columns) {
      for (const item of column.items) {
        const y = this.yOf(item.energy);
        if (y < MARGIN.top - 2 || y > this.height - MARGIN.bottom + 2) continue;
        if (item.level) {
          const width = this.selectedLevel === item.level.index ? 3 : 1.4;
          svg += `<line x1="${column.left}" x2="${column.right}" y1="${y}" y2="${y}" stroke="var(--${item.level.parity})" stroke-width="${width}"/>`;
        } else {
          svg += this.drawTable1Entry(item.table1, column, y);
        }
      }
    }
    return svg;
  },

  // Table I entry: a thick grey bar, dashed with an error bar if the energy is an estimate
  drawTable1Entry(row, column, y) {
    const uncertainty = row.E_uncertainty_cm || 0;
    let svg = `<g class="table1" data-row="${escapeHtml(JSON.stringify(row))}">` +
      `<line x1="${column.left}" x2="${column.right}" y1="${y}" y2="${y}" stroke="var(--muted)" stroke-width="3" stroke-dasharray="${uncertainty ? '3 2' : ''}"/>`;
    if (uncertainty) {
      svg += `<line x1="${column.centre}" x2="${column.centre}" y1="${this.yOf(row.E_cm - uncertainty)}" y2="${this.yOf(row.E_cm + uncertainty)}" stroke="var(--muted)"/>`;
    }
    if (this.settings.columnsBy !== 'config') {
      svg += `<text x="${column.left}" y="${y - 4}" font-size="10" style="fill:var(--muted)">${escapeHtml(row.config)}</text>`;
    }
    return svg + '</g>';
  },

  // ---------- interaction ----------

  // The level under the mouse pointer (within 5 pixels), or null. Levels are thin lines, so
  // instead of relying on the browser to detect the hover, we look for the nearest one ourselves.
  levelAt(event) {
    const box = this.svg.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    const column = (this.columns || []).find(c => x >= c.left - 3 && x <= c.right + 3);
    if (!column) return null;
    let nearest = null, nearestDistance = 5;
    for (const item of column.items) {
      if (!item.level) continue;
      const distance = Math.abs(this.yOf(item.energy) - y);
      if (distance < nearestDistance) { nearest = item.level; nearestDistance = distance; }
    }
    return nearest;
  },

  addMouseHandlers() {
    const svg = this.svg;
    const plotHeight = () => this.height - MARGIN.top - MARGIN.bottom;

    svg.onwheel = event => {                       // zoom around the energy under the pointer
      event.preventDefault();
      const fraction = (event.clientY - svg.getBoundingClientRect().top - MARGIN.top) / plotHeight();
      const centre = this.energyTo - fraction * (this.energyTo - this.energyFrom);
      const factor = event.deltaY > 0 ? 1.18 : 1 / 1.18;
      this.energyFrom = centre - (centre - this.energyFrom) * factor;
      this.energyTo = centre + (this.energyTo - centre) * factor;
      this.draw();
    };

    let drag = null;                               // set while the mouse button is held down
    svg.onmousedown = event => { drag = { startY: event.clientY, from: this.energyFrom, to: this.energyTo, moved: false }; };
    window.addEventListener('mouseup', () => { drag = null; });

    svg.onmousemove = event => {
      if (drag && Math.abs(event.clientY - drag.startY) > 3) {
        drag.moved = true;
        const shift = (event.clientY - drag.startY) / plotHeight() * (drag.to - drag.from);
        this.energyFrom = drag.from + shift;
        this.energyTo = drag.to + shift;
        this.draw();
        app.showTooltip(event, null);
        return;
      }
      app.showTooltip(event, this.tooltipFor(event));
    };
    svg.onmouseleave = event => app.showTooltip(event, null);

    svg.onclick = event => {
      if (drag && drag.moved) return;
      const level = this.levelAt(event);
      this.selectedLevel = level && this.selectedLevel !== level.index ? level.index : null;
      this.draw();
    };
  },

  tooltipFor(event) {
    const level = this.levelAt(event);
    if (level) {
      return `<b>${app.formatEnergy(level.energy)} ${app.unitLabel()}</b><br>${app.describeLevel(level)}` +
        (level.lande_g_raw ? '<br>g = ' + escapeHtml(level.lande_g_raw) : '') +
        (level.component_1 ? '<br>' + escapeHtml(level.component_1) : '') +
        `<br><span class="note">${escapeHtml(app.sourceName(level.source))}</span>`;
    }
    if (event.target.classList.contains('transition')) return `λ = ${event.target.dataset.wavelength} nm`;
    const table1 = event.target.closest && event.target.closest('.table1');
    if (table1) {
      const row = JSON.parse(table1.dataset.row);
      const uncertainty = row.E_uncertainty_cm ? ' ± ' + app.formatEnergy(row.E_uncertainty_cm) : '';
      return `<b>${escapeHtml(row.config)}</b> ${escapeHtml(row.term)} J=${escapeHtml(row.J)}<br>` +
        `lowest level: ${app.formatEnergy(row.E_cm)}${uncertainty} ${app.unitLabel()}<br>(${row.kind}; Table I)`;
    }
    return null;
  },

  // Text under the diagram: the selected level and its lines, or help plus any ionization limit off the top.
  showInfo() {
    if (this.selectedLevel != null) {
      const level = app.levels[this.selectedLevel];
      const lines = app.lines.filter(line => line.odd_level_index === level.index || line.even_level_index === level.index);
      const lineList = lines.length
        ? `${lines.length} tabulated line(s): ` + lines.map(line => `${line.wavelength_nm} nm (I=${escapeHtml(line.intensity_raw)})`).join(', ')
        : 'No selected lines from this level in the compilation.';
      this.infoLine.innerHTML = `<b>${app.formatEnergy(level.energy)} ${app.unitLabel()}</b>: ${app.describeLevel(level)}; ` +
        `refs ${app.referencesWithCitations(level.ref_discovery)} ${app.referencesWithCitations(level.ref_identification)}<br>${lineList}`;
      return;
    }
    const offTop = this.settings.showIonizationLimit
      ? app.spectrum.ionization_limits.filter(limit => limit.ionization_limit_cm > this.energyTo) : [];
    const describe = limit => app.formatEnergy(limit.ionization_limit_cm) + ' ' + app.unitLabel() + (limit.method ? ' (' + escapeHtml(limit.method) + ')' : '');
    this.infoLine.innerHTML = DIAGRAM_HELP +
      (offTop.length ? ` Ionization limit(s) above the plotted range: ${offTop.map(describe).join(', ')}. Scroll out to see them.` : '');
  },

  // Save the diagram as a stand-alone SVG file, with the theme colours filled in.
  saveSVG() {
    const copy = this.svg.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', this.width);
    copy.setAttribute('height', this.height);
    const styles = getComputedStyle(document.documentElement);
    let text = new XMLSerializer().serializeToString(copy);
    text = text.replace(/var\(--([a-z-]+)\)/g, (_, name) => styles.getPropertyValue('--' + name).trim() || '#000');
    text = text.replace('<defs>', '<style>text{font-family:Helvetica,Arial,sans-serif}</style><defs>');
    downloadFile(app.spectrumFileName() + '_levels.svg', text, 'image/svg+xml');
  },
});

// A round tick spacing (1, 2 or 5 times a power of ten) close to the given value
function niceStep(rough) {
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const mantissa = rough / power;
  const nice = mantissa < 1.5 ? 1 : mantissa < 3.5 ? 2 : mantissa < 7.5 ? 5 : 10;
  return nice * power;
}

function formatTick(value, step) {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
