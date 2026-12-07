/*
 * Core of the website: loads the data, keeps track of the selected spectrum and tab,
 * and provides small helpers shared by the tabs (unit conversion, tooltips, CSV download).
 *
 * Each tab lives in its own file and registers itself with app.addTab(name, tab),
 * where tab.render(container) draws the tab into the given element.
 */

const EV_PER_WAVENUMBER = 1.239841984332e-4;   // 1 cm^-1 in eV
const BOLTZMANN_WAVENUMBER = 0.6950348004;     // k_B in cm^-1 per K
const BOLTZMANN_EV = 8.617333262e-5;           // k_B in eV per K

const app = {
  spectraIndex: [],      // one entry per spectrum (json/index.json)
  sources: {},           // source key -> citation (json/sources.json)
  loadedSpectra: {},     // cache of json/spectra/<name>.json
  spectrum: null,        // the selected spectrum, as loaded from its JSON file
  levels: [],            // its levels, as objects
  lines: [],             // its lines, as objects
  energyUnit: 'cm',      // 'cm' or 'eV'
  currentTab: 'levels',
  tabs: {},

  addTab(name, tab) {
    this.tabs[name] = tab;
  },

  async start() {
    this.spectraIndex = await fetchJSON('json/index.json');
    this.sources = await fetchJSON('json/sources.json').catch(() => ({}));
    this.drawElementButtons();
    for (const button of document.querySelectorAll('.tab')) {
      button.onclick = () => this.show(this.spectrumFileName(), button.dataset.tab);
    }
    for (const link of document.querySelectorAll('[data-goto]')) {
      link.onclick = event => { event.preventDefault(); this.show(this.spectrumFileName(), link.dataset.goto); };
    }
    window.addEventListener('hashchange', () => this.showFromAddress());
    this.showFromAddress();
  },

  // The address bar holds the current view, e.g. ...#U_II/diagram, so views can be bookmarked and shared.
  show(spectrumFile, tab) {
    location.hash = spectrumFile + '/' + (tab || this.currentTab);
  },

  async showFromAddress() {
    let [spectrumFile, tab] = decodeURIComponent(location.hash.slice(1)).split('/');
    if (!this.spectraIndex.some(entry => entry.file === spectrumFile)) spectrumFile = 'U_II';
    this.currentTab = this.tabs[tab] ? tab : 'levels';
    await this.loadSpectrum(spectrumFile);

    for (const button of document.querySelectorAll('.tab')) {
      button.classList.toggle('active', button.dataset.tab === this.currentTab);
    }
    for (const view of document.querySelectorAll('.view')) {
      view.style.display = view.id === 'view-' + this.currentTab ? '' : 'none';
    }
    this.drawIonButtons();
    this.tabs[this.currentTab].render(document.getElementById('view-' + this.currentTab));
    document.title = this.spectrum.spectrum + ' energy levels | Actinide Levels';
  },

  spectrumFileName() {
    return this.spectrum ? this.spectrum.spectrum.replace(' ', '_') : 'U_II';
  },

  async loadSpectrum(file) {
    if (this.spectrum && this.spectrumFileName() === file) return;
    if (!this.loadedSpectra[file]) this.loadedSpectra[file] = await fetchJSON('json/spectra/' + file + '.json');
    const data = this.loadedSpectra[file];
    this.spectrum = data;
    this.summary = this.spectraIndex.find(entry => entry.file === file);

    // The JSON stores rows as lists; turn them into objects with named fields
    this.levels = data.levels.map((row, index) => {
      const level = rowToObject(data.level_keys, row);
      level.index = index;
      level.energy = Number(level.E_cm);                                   // cm^-1
      level.Jvalue = level.J === '' ? null : Number(level.J);              // null if J is ambiguous
      level.weight = level.stat_weight === '' ? null : Number(level.stat_weight);
      return level;
    });
    this.lines = data.lines.map(row => rowToObject(data.line_keys, row));
  },

  drawElementButtons() {
    const elements = [];
    for (const entry of this.spectraIndex) {
      if (!elements.some(e => e.symbol === entry.element)) {
        elements.push({ symbol: entry.element, Z: entry.Z, name: entry.name });
      }
    }
    const container = document.getElementById('element-buttons');
    container.innerHTML = elements.map(element => {
      const levelCount = this.spectraIndex.filter(entry => entry.element === element.symbol)
        .reduce((sum, entry) => sum + entry.n_levels, 0);
      return `<button class="element${levelCount ? '' : ' empty'}" data-element="${element.symbol}" title="${element.name}: ${levelCount} levels">
        <span class="z">${element.Z}</span><span class="symbol">${element.symbol}</span></button>`;
    }).join('');
    for (const button of container.querySelectorAll('.element')) {
      button.onclick = () => {
        // open the lowest ion stage that has levels (or the lowest one, if none has)
        const spectra = this.spectraIndex.filter(entry => entry.element === button.dataset.element);
        const first = spectra.find(entry => entry.n_levels > 0) || spectra[0];
        this.show(first.file, this.currentTab);
      };
    }
  },

  drawIonButtons() {
    const element = this.spectrum.spectrum.split(' ')[0];
    for (const button of document.querySelectorAll('.element')) {
      button.classList.toggle('active', button.dataset.element === element);
    }
    const container = document.getElementById('ion-buttons');
    const spectra = this.spectraIndex.filter(entry => entry.element === element);
    container.innerHTML = `<span class="element-name">${spectra[0].name}</span>` + spectra.map(entry => {
      const label = entry.n_levels ? entry.n_levels + ' levels' : entry.n_lowest_config ? 'configurations only' : 'no data yet';
      const active = entry.spectrum === this.spectrum.spectrum ? ' active' : '';
      return `<button class="ion${active}" data-file="${entry.file}">${entry.spectrum} <small>${label}</small></button>`;
    }).join('');
    for (const button of container.querySelectorAll('.ion')) {
      button.onclick = () => this.show(button.dataset.file, this.currentTab);
    }
  },

  // ---------- energy units ----------

  inCurrentUnit(wavenumber) {
    return this.energyUnit === 'eV' ? wavenumber * EV_PER_WAVENUMBER : wavenumber;
  },

  unitLabel() {
    return this.energyUnit === 'eV' ? 'eV' : 'cm⁻¹';
  },

  formatEnergy(wavenumber) {
    if (this.energyUnit === 'eV') return (wavenumber * EV_PER_WAVENUMBER).toFixed(5);
    const decimals = String(wavenumber).split('.')[1] || '';      // keep the printed precision
    return Number(wavenumber).toFixed(decimals.length);
  },

  // A small cm^-1 / eV switch; calls onChange after the unit changes.
  unitSwitch(onChange) {
    const toggle = createElement('span', { className: 'segmented' },
      '<button data-unit="cm">cm⁻¹</button><button data-unit="eV">eV</button>');
    const highlight = () => {
      for (const button of toggle.querySelectorAll('button')) button.classList.toggle('on', button.dataset.unit === this.energyUnit);
    };
    for (const button of toggle.querySelectorAll('button')) {
      button.onclick = () => { this.energyUnit = button.dataset.unit; highlight(); onChange(); };
    }
    highlight();
    return toggle;
  },

  // ---------- references and sources ----------

  // Reference codes are written in different ways ('unp 2', 'up.2', ...); this matches the conversion script.
  normaliseReferenceCode(code) {
    return code.replace(/\s/g, '').replace(/\.+$/, '').replace(/^(?:unp|up|n\.p)\.?/, 'unp.').replace(/(\d)[,*-](?=\d)/g, '$1.');
  },

  // '(46.2)' -> the same text, with the full citation shown on hover
  referencesWithCitations(text) {
    if (!text) return '';
    return text.replace(/\(([^)]*)\)/g, (bracketed, code) => {
      const citation = this.spectrum.references[this.normaliseReferenceCode(code)];
      return citation ? `<span class="ref" title="${escapeHtml(citation)}">${escapeHtml(bracketed)}</span>` : escapeHtml(bracketed);
    });
  },

  sourceName(key) {
    return (this.sources[key] && this.sources[key].short) || key;
  },

  sourceWithCitation(key) {
    const source = this.sources[key];
    return source ? `<span class="ref" title="${escapeHtml(source.citation)}">${escapeHtml(source.short)}</span>` : escapeHtml(key);
  },

  describeLevel(level) {
    return `${level.config || '<i>no designation</i>'} ${level.term || ''} J=${level.J_raw || '?'} (${level.parity})`;
  },

  // ---------- tooltip and downloads ----------

  showTooltip(event, html) {
    const tooltip = document.getElementById('tooltip');
    if (!html) { tooltip.style.display = 'none'; return; }
    tooltip.innerHTML = html;
    tooltip.style.display = 'block';
    tooltip.style.left = Math.min(event.clientX + 14, innerWidth - tooltip.offsetWidth - 8) + 'px';
    tooltip.style.top = Math.min(event.clientY + 14, innerHeight - tooltip.offsetHeight - 8) + 'px';
  },

  downloadCSV(fileName, header, rows) {
    const quote = value => {
      value = value == null ? '' : String(value);
      return /[",\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
    };
    const text = [header, ...rows].map(row => row.map(quote).join(',')).join('\n');
    downloadFile(fileName, text, 'text/csv');
  },
};

// ---------- general helpers ----------

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + ': ' + response.status);
  return response.json();
}

function rowToObject(keys, row) {
  const object = {};
  keys.forEach((key, i) => { object[key] = row[i]; });
  return object;
}

function escapeHtml(text) {
  const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return String(text == null ? '' : text).replace(/[&<>"]/g, character => replacements[character]);
}

function createElement(tag, properties = {}, html = '') {
  const element = document.createElement(tag);
  Object.assign(element, properties);
  if (html) element.innerHTML = html;
  return element;
}

function downloadFile(fileName, content, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = fileName;
  link.click();
}

// '9/2' -> 4.5; used to sort J values. Unreadable values sort last.
function numericJ(text) {
  const match = String(text).match(/(\d+)(?:\/(2))?/);
  if (!match) return 99;
  return match[2] ? match[1] / 2 : Number(match[1]);
}

function noLevelsMessage() {
  const name = app.spectrum.spectrum;
  let message = `No individual levels of <b>${name}</b> are tabulated here yet.`;
  if (!app.spectrum.lowest_configurations.length) {
    message += ' Blaise &amp; Wyart contains no data for this spectrum; later measurements will be added as they are compiled.';
  }
  if (app.spectrum.lowest_configurations.length) {
    message += ` The lowest level of each configuration (Introduction, Table I) is shown in the <a href="#${app.spectrumFileName()}/diagram">level diagram</a>.`;
  }
  return message;
}
