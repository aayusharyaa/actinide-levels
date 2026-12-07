/*
 * "Partition function" tab:  Z(T) = sum over levels of (2J+1) exp(-E / kT).
 */

// levels: objects with .energy (cm^-1) and .weight (2J+1, or null to skip);
// only levels at or below maximumEnergy (cm^-1) are included.
function partitionFunction(levels, temperatureK, maximumEnergy = Infinity) {
  const kT = BOLTZMANN_WAVENUMBER * temperatureK;
  let sum = 0;
  for (const level of levels) {
    if (level.weight != null && level.energy <= maximumEnergy) sum += level.weight * Math.exp(-level.energy / kT);
  }
  return sum;
}

// Levels above the (lowest) ionization limit are excluded unless the user asks for all levels
function energyCutoff(spectrum, includeAll) {
  const limits = spectrum.ionization_limits.map(limit => limit.ionization_limit_cm);
  return includeAll || !limits.length ? Infinity : Math.min(...limits);
}

app.addTab('partition', {
  inputs: { temperature: 5000, unit: 'K', includeAll: false, curveFrom: 1000, curveTo: 30000 },

  render(container) {
    const inputs = this.inputs;
    container.innerHTML = '';
    if (!app.levels.length) {
      container.append(createElement('div', { className: 'panel note' }, noLevelsMessage()));
      return;
    }
    container.innerHTML = `
      <div class="two-columns">
        <div class="panel">
          <div class="controls first">
            <label>T <input id="temperature" type="number" step="any" value="${inputs.temperature}"></label>
            <select id="temperature-unit">
              <option ${inputs.unit === 'K' ? 'selected' : ''}>K</option>
              <option ${inputs.unit === 'eV' ? 'selected' : ''}>eV</option>
            </select>
          </div>
          <div class="controls">
            <label>Levels included
              <select id="included-levels">
                <option value="below-limit" ${inputs.includeAll ? '' : 'selected'}>below the lowest tabulated ionization limit</option>
                <option value="all" ${inputs.includeAll ? 'selected' : ''}>all tabulated levels</option>
              </select>
            </label>
          </div>
          <p class="formula"><i>Z</i>(<i>T</i>) = &sum;<sub><i>i</i></sub> (2<i>J<sub>i</sub></i> + 1) exp(&minus;<i>E<sub>i</sub></i> / <i>kT</i>)</p>
          <div class="result" id="result"></div>
          <div class="note" id="details"></div>
          <h3>Curve</h3>
          <div class="controls first">
            <label>T from <input id="curve-from" type="number" value="${inputs.curveFrom}"></label>
            <label>to <input id="curve-to" type="number" value="${inputs.curveTo}"> K</label>
          </div>
          <div class="controls">
            <button class="button" id="download-this">Download Z(T) table (CSV)</button>
            <button class="button" id="download-all">Z(T) for all spectra (CSV)</button>
          </div>
          <p class="note">Statistical weight g = 2J+1. Levels whose J is given as a range or as alternatives (e.g. "5-6") get the mean
          weight of the possibilities; levels without J are skipped. Only experimentally known levels are listed, so Z(T) is a
          <b>lower limit</b> that becomes increasingly incomplete at high T (watch the fraction contributed by the highest levels).</p>
        </div>
        <div class="panel">
          <svg id="partition-plot"></svg>
          <div class="note" id="largest-terms"></div>
        </div>
      </div>`;

    const field = id => container.querySelector('#' + id);
    const readInputs = () => {
      inputs.temperature = Number(field('temperature').value);
      inputs.unit = field('temperature-unit').value;
      inputs.includeAll = field('included-levels').value === 'all';
      inputs.curveFrom = Number(field('curve-from').value);
      inputs.curveTo = Number(field('curve-to').value);
      this.update(container);
    };
    for (const id of ['temperature', 'temperature-unit', 'included-levels', 'curve-from', 'curve-to']) field(id).oninput = readInputs;
    field('download-this').onclick = () => this.downloadTable();
    field('download-all').onclick = () => this.downloadAllSpectra(field('download-all'));
    this.update(container);
  },

  // Temperatures of the curve and the CSV table: 61 points, evenly spaced in log T
  temperatureGrid() {
    const from = Math.max(this.inputs.curveFrom, 10);
    const to = Math.max(this.inputs.curveTo, from * 1.01);
    const points = 60;
    return Array.from({ length: points + 1 }, (_, i) => Number((from * Math.pow(to / from, i / points)).toPrecision(5)));
  },

  update(container) {
    const inputs = this.inputs;
    const temperature = inputs.unit === 'eV' ? inputs.temperature / BOLTZMANN_EV : inputs.temperature;
    const cutoff = energyCutoff(app.spectrum, inputs.includeAll);
    const kT = BOLTZMANN_WAVENUMBER * temperature;
    const Z = partitionFunction(app.levels, temperature, cutoff);

    const used = app.levels.filter(level => level.weight != null && level.energy <= cutoff);
    const skipped = app.levels.filter(level => level.weight == null).length;
    const ambiguous = used.filter(level => level.Jvalue == null).length;
    const highest = Math.max(...used.map(level => level.energy));
    const term = level => level.weight * Math.exp(-level.energy / kT);
    const fromTopFifth = used.filter(level => level.energy > 0.8 * highest).reduce((sum, level) => sum + term(level), 0) / Z;
    const largest = used.map(level => ({ level, share: term(level) / Z })).sort((a, b) => b.share - a.share).slice(0, 6);

    container.querySelector('#result').textContent = `Z(${inputs.temperature} ${inputs.unit}) = ${Z.toPrecision(6)}`;
    container.querySelector('#details').innerHTML =
      `T = ${temperature.toFixed(1)} K = ${(temperature * BOLTZMANN_EV).toFixed(4)} eV; kT = ${kT.toFixed(1)} cm⁻¹.<br>` +
      `${used.length} levels used (highest at ${highest.toFixed(0)} cm⁻¹ = ${(highest / kT).toFixed(1)} kT)` +
      (cutoff < Infinity ? `, cut at ${cutoff.toFixed(0)} cm⁻¹` : '') +
      `; ${ambiguous} with ambiguous J; ${skipped} skipped (no J).<br>` +
      `Levels in the top 20% of the tabulated energy range contribute <b>${(100 * fromTopFifth).toFixed(2)}%</b>` +
      (fromTopFifth > 0.05 ? ': the missing (unobserved) levels probably matter here.' : '.');
    container.querySelector('#largest-terms').innerHTML = 'Largest contributions: ' + largest.map(({ level, share }) =>
      `${level.energy.toFixed(0)} cm⁻¹ (J=${escapeHtml(level.J_raw)}, ${(100 * share).toFixed(1)}%)`).join(', ');
    this.drawCurve(container.querySelector('#partition-plot'), temperature, cutoff);
  },

  // Z(T) against T, both on logarithmic axes
  drawCurve(svg, currentTemperature, cutoff) {
    const temperatures = this.temperatureGrid();
    const values = temperatures.map(T => partitionFunction(app.levels, T, cutoff));
    const width = svg.clientWidth || 600, height = svg.clientHeight || 400;
    const margin = { left: 62, right: 14, top: 14, bottom: 42 };

    const log = Math.log10;
    const xFrom = log(temperatures[0]), xTo = log(temperatures[temperatures.length - 1]);
    const yFrom = Math.floor(log(Math.max(Math.min(...values), 1e-3)));
    const yTo = Math.ceil(log(Math.max(...values)) + 0.01);
    const xOf = T => margin.left + (width - margin.left - margin.right) * (log(T) - xFrom) / (xTo - xFrom);
    const yOf = Z => margin.top + (height - margin.top - margin.bottom) * (1 - (log(Z) - yFrom) / (yTo - yFrom));

    let drawing = '';
    // grid lines at 1, 2 and 5 times each power of ten
    for (let power = yFrom; power <= yTo; power++) {
      for (const factor of [1, 2, 5]) {
        const Z = factor * 10 ** power;
        if (log(Z) < yFrom || log(Z) > yTo) continue;
        drawing += `<line x1="${margin.left}" x2="${width - margin.right}" y1="${yOf(Z)}" y2="${yOf(Z)}" stroke="var(--line)"/>` +
                   `<text x="${margin.left - 6}" y="${yOf(Z) + 4}" font-size="11" text-anchor="end">${Z >= 1 ? Z : Z.toPrecision(1)}</text>`;
      }
    }
    for (let power = Math.floor(xFrom); power <= Math.ceil(xTo); power++) {
      for (const factor of [1, 2, 5]) {
        const T = factor * 10 ** power;
        if (log(T) < xFrom - 1e-9 || log(T) > xTo + 1e-9) continue;
        drawing += `<line x1="${xOf(T)}" x2="${xOf(T)}" y1="${margin.top}" y2="${height - margin.bottom}" stroke="var(--line)"/>` +
                   `<text x="${xOf(T)}" y="${height - margin.bottom + 15}" font-size="11" text-anchor="middle">${T.toLocaleString('en-US')}</text>`;
      }
    }
    drawing += `<text x="${(width + margin.left) / 2}" y="${height - 6}" text-anchor="middle" font-size="12">T (K)</text>` +
               `<text transform="translate(14,${height / 2}) rotate(-90)" text-anchor="middle" font-size="12">Z(T), ${app.spectrum.spectrum}</text>`;
    const points = temperatures.map((T, i) => xOf(T) + ',' + yOf(Math.max(values[i], 10 ** yFrom))).join(' ');
    drawing += `<polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${points}"/>`;
    if (currentTemperature >= temperatures[0] && currentTemperature <= temperatures[temperatures.length - 1]) {
      const Z = partitionFunction(app.levels, currentTemperature, cutoff);
      drawing += `<circle cx="${xOf(currentTemperature)}" cy="${yOf(Z)}" r="4" fill="var(--accent)"/>`;
    }
    svg.innerHTML = drawing;
  },

  downloadTable() {
    const cutoff = energyCutoff(app.spectrum, this.inputs.includeAll);
    const rows = this.temperatureGrid().map(T =>
      [T, (T * BOLTZMANN_EV).toPrecision(6), partitionFunction(app.levels, T, cutoff).toPrecision(8)]);
    app.downloadCSV(app.spectrumFileName() + '_partition_function.csv', ['T_K', 'T_eV', 'Z'], rows);
  },

  // One CSV with a column per spectrum (this loads every spectrum's data file)
  async downloadAllSpectra(button) {
    button.disabled = true;
    button.textContent = 'Loading all spectra…';
    const temperatures = this.temperatureGrid();
    const spectra = app.spectraIndex.filter(entry => entry.n_levels > 0);
    const columns = [];
    for (const entry of spectra) {
      if (!app.loadedSpectra[entry.file]) app.loadedSpectra[entry.file] = await fetchJSON('json/spectra/' + entry.file + '.json');
      const data = app.loadedSpectra[entry.file];
      const levels = data.levels.map(row => {
        const level = rowToObject(data.level_keys, row);
        return { energy: Number(level.E_cm), weight: level.stat_weight === '' ? null : Number(level.stat_weight) };
      });
      const cutoff = energyCutoff(data, this.inputs.includeAll);
      columns.push(temperatures.map(T => partitionFunction(levels, T, cutoff).toPrecision(7)));
    }
    const header = ['T_K', ...spectra.map(entry => entry.file)];
    const rows = temperatures.map((T, i) => [T, ...columns.map(column => column[i])]);
    app.downloadCSV('actinide_partition_functions.csv', header, rows);
    button.disabled = false;
    button.textContent = 'Z(T) for all spectra (CSV)';
  },
});
