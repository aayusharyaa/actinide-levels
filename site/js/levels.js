/*
 * "Levels" tab: a table of energy levels that can be sorted (click a column heading)
 * and filtered by source, parity, J, configuration, free text and energy range.
 */

const LEVEL_TABLE_COLUMNS = [   // [field, heading]
  ['energy', 'E'],
  ['parity', 'Parity'],
  ['J', 'J'],
  ['config', 'Configuration'],
  ['term', 'Term'],
  ['lande_g_raw', 'g'],
  ['isotope_shift_raw', 'ΔT (10⁻³ cm⁻¹)'],
  ['hfs_W', 'W'],
  ['hfs_A', 'A'],
  ['hfs_B', 'B'],
  ['component_1', '1st component'],
  ['component_2', '2nd component'],
  ['ref_discovery', 'Ref. (disc.)'],
  ['ref_identification', 'Ref. (ident.)'],
  ['source', 'Source'],
  ['note', 'Note'],
];

const LEVEL_DOWNLOAD_COLUMNS = [
  'source', 'E_cm', 'E_raw', 'parity', 'J', 'J_raw', 'stat_weight', 'config', 'term', 'lande_g_raw',
  'isotope_shift_raw', 'hfs_W', 'hfs_A', 'hfs_B', 'component_1', 'component_2',
  'ref_discovery', 'ref_identification', 'note',
];

app.addTab('levels', {
  filters: { source: 'all', parity: 'all', J: 'all', config: 'all', search: '', minimum: '', maximum: '' },
  sortBy: 'energy',
  descending: false,

  render(container) {
    const filters = this.filters;
    if (this.drawnFor !== app.spectrum.spectrum) {        // new spectrum: reset the spectrum-specific filters
      Object.assign(filters, { source: 'all', J: 'all', config: 'all' });
      this.drawnFor = app.spectrum.spectrum;
    }
    container.innerHTML = '';
    if (!app.levels.length) {
      container.append(createElement('div', { className: 'panel note' }, noLevelsMessage()));
      return;
    }

    const redraw = () => this.render(container);
    const sources = [...new Set(app.levels.map(level => level.source))];
    const Jvalues = [...new Set(app.levels.map(level => level.J_raw))]
      .sort((a, b) => numericJ(a) - numericJ(b) || a.localeCompare(b));
    const configurations = [...new Set(app.levels.map(level => level.config).filter(Boolean))];

    const sourceMenu = dropdown('all sources', sources.map(key => [key, app.sourceName(key)]), filters.source,
      value => { filters.source = value; redraw(); });
    const JMenu = dropdown('all J', Jvalues.map(J => [J, J]), filters.J,
      value => { filters.J = value; redraw(); });
    const configurationMenu = dropdown('all configurations', configurations.map(c => [c, c]), filters.config,
      value => { filters.config = value; redraw(); });

    const parityButtons = createElement('span', { className: 'segmented' },
      ['all', 'even', 'odd'].map(parity => `<button data-parity="${parity}" class="${filters.parity === parity ? 'on' : ''}">${parity}</button>`).join(''));
    for (const button of parityButtons.querySelectorAll('button')) {
      button.onclick = () => { filters.parity = button.dataset.parity; redraw(); };
    }

    const searchBox = createElement('input', { type: 'search', placeholder: 'search configuration, term, reference…', value: filters.search });
    searchBox.oninput = () => { filters.search = searchBox.value; this.fillTable(); };
    const minimumBox = createElement('input', { type: 'number', placeholder: 'min', value: filters.minimum, step: 'any' });
    const maximumBox = createElement('input', { type: 'number', placeholder: 'max', value: filters.maximum, step: 'any' });
    minimumBox.oninput = () => { filters.minimum = minimumBox.value; this.fillTable(); };
    maximumBox.oninput = () => { filters.maximum = maximumBox.value; this.fillTable(); };

    const downloadButton = createElement('button', { className: 'button', textContent: 'Download shown rows (CSV)' });
    downloadButton.onclick = () => app.downloadCSV(app.spectrumFileName() + '_levels_selection.csv', LEVEL_DOWNLOAD_COLUMNS,
      this.shownLevels.map(level => LEVEL_DOWNLOAD_COLUMNS.map(column => level[column])));

    const controls = createElement('div', { className: 'controls' });
    controls.append(
      labelled('Source', sourceMenu), labelled('Parity', parityButtons), labelled('J', JMenu),
      labelled('Configuration', configurationMenu), searchBox,
      labelled('E range (' + app.unitLabel() + ')', minimumBox, maximumBox),
      app.unitSwitch(redraw), downloadButton);
    this.summaryLine = createElement('div', { className: 'summary' });
    this.tableBox = createElement('div', { className: 'table-box' });
    container.append(controls, this.summaryLine, this.tableBox);
    this.fillTable();
  },

  passesFilters(level) {
    const filters = this.filters;
    const search = filters.search.trim().toLowerCase();
    const minimum = filters.minimum === '' ? -Infinity : Number(filters.minimum);
    const maximum = filters.maximum === '' ? Infinity : Number(filters.maximum);
    const searchable = [level.config, level.term, level.ref_discovery, level.ref_identification, level.component_1, level.note].join(' ').toLowerCase();
    const energy = app.inCurrentUnit(level.energy);
    return (filters.source === 'all' || level.source === filters.source)
      && (filters.parity === 'all' || level.parity === filters.parity)
      && (filters.J === 'all' || level.J_raw === filters.J)
      && (filters.config === 'all' || level.config === filters.config)
      && (!search || searchable.includes(search))
      && energy >= minimum && energy <= maximum;
  },

  sortValue(level) {
    if (this.sortBy === 'energy') return level.energy;
    if (this.sortBy === 'J') return level.Jvalue ?? numericJ(level.J_raw);
    if (this.sortBy === 'lande_g_raw') return parseFloat(level.lande_g_raw) || -1;
    return level[this.sortBy] || '';
  },

  fillTable() {
    const direction = this.descending ? -1 : 1;
    const levels = app.levels.filter(level => this.passesFilters(level));
    levels.sort((a, b) => {
      const x = this.sortValue(a), y = this.sortValue(b);
      if (x < y) return -direction;
      if (x > y) return direction;
      return a.energy - b.energy;
    });
    this.shownLevels = levels;

    // Only show columns that have data for this spectrum
    const alwaysShown = ['energy', 'parity', 'J'];
    const columns = LEVEL_TABLE_COLUMNS.filter(([field]) => alwaysShown.includes(field) || app.levels.some(level => level[field]));

    const headings = columns.map(([field, heading]) => {
      const sorted = this.sortBy === field ? 'sorted' + (this.descending ? ' descending' : '') : '';
      const text = field === 'energy' ? 'E (' + app.unitLabel() + ')' : heading;
      return `<th data-field="${field}" class="${sorted}">${text}</th>`;
    }).join('');
    const rows = levels.map(level => '<tr>' + columns.map(([field]) => tableCell(level, field)).join('') + '</tr>').join('');
    this.tableBox.innerHTML = `<table class="data"><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table>`;

    for (const heading of this.tableBox.querySelectorAll('th')) {
      heading.onclick = () => {
        if (this.sortBy === heading.dataset.field) this.descending = !this.descending;
        else { this.sortBy = heading.dataset.field; this.descending = false; }
        this.fillTable();
      };
    }

    const even = levels.filter(level => level.parity === 'even').length;
    this.summaryLine.textContent = `${levels.length} of ${app.levels.length} levels shown (${even} even, ${levels.length - even} odd). ` +
      'Hover over a reference code for the citation; * marks values printed with ? or brackets in the original.';
  },
});

function tableCell(level, field) {
  switch (field) {
    case 'energy': {
      const doubtful = /[?(\[x]/.test(level.E_raw) ? ` <span class="flag" title="as printed: ${escapeHtml(level.E_raw)}">*</span>` : '';
      return `<td class="number">${app.formatEnergy(level.energy)}${doubtful}</td>`;
    }
    case 'J': return `<td>${escapeHtml(level.J_raw)}</td>`;
    case 'parity': return `<td class="${level.parity}">${level.parity}</td>`;
    case 'ref_discovery':
    case 'ref_identification': return `<td>${app.referencesWithCitations(level[field])}</td>`;
    case 'source': return `<td>${app.sourceWithCitation(level.source)}</td>`;
    default: return `<td>${escapeHtml(level[field])}</td>`;
  }
}

// A <select> with an "all" option first. options = [[value, label], ...]
function dropdown(allLabel, options, selected, onChange) {
  const html = `<option value="all">${allLabel}</option>` + options.map(([value, label]) =>
    `<option value="${escapeHtml(value)}" ${value === selected ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const menu = createElement('select', {}, html);
  menu.onchange = () => onChange(menu.value);
  return menu;
}

function labelled(text, ...inputs) {
  const label = createElement('label', {}, text);
  label.append(...inputs);
  return label;
}
