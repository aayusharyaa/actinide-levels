/*
 * "Lines" tab: the selected classified lines of Blaise & Wyart ("Selected wavelengths" section),
 * each linked to its lower and upper level in the level table.
 */

const LINE_DOWNLOAD_COLUMNS = ['wavelength_nm', 'wavenumber_vac_cm', 'intensity_raw',
  'E_odd_raw', 'J_odd_raw', 'E_even_raw', 'J_even_raw', 'ritz_minus_obs_cm', 'ref_wavelengths'];

app.addTab('lines', {
  filters: { shortest: '', longest: '', onlyToCheck: false },
  show: { wavenumber: false, asPrinted: false },     // optional columns
  descending: false,

  render(container) {
    const filters = this.filters, show = this.show;
    container.innerHTML = '';
    if (!app.lines.length) {
      container.append(createElement('div', { className: 'panel note' }, `No selected lines are given for <b>${app.spectrum.spectrum}</b>.`));
      return;
    }
    const shortestBox = createElement('input', { type: 'number', placeholder: 'min nm', value: filters.shortest });
    const longestBox = createElement('input', { type: 'number', placeholder: 'max nm', value: filters.longest });
    shortestBox.oninput = () => { filters.shortest = shortestBox.value; this.fillTable(); };
    longestBox.oninput = () => { filters.longest = longestBox.value; this.fillTable(); };

    const checkbox = (object, key, text) => {
      const label = createElement('label');
      const box = createElement('input', { type: 'checkbox', checked: object[key] });
      box.onchange = () => { object[key] = box.checked; this.fillTable(); };
      label.append(box, text);
      return label;
    };

    const downloadButton = createElement('button', { className: 'button', textContent: 'Download shown rows (CSV)' });
    downloadButton.onclick = () => app.downloadCSV(app.spectrumFileName() + '_lines_selection.csv',
      [...LINE_DOWNLOAD_COLUMNS, 'lower_E_cm', 'upper_E_cm'],
      this.shownLines.map(line => [...LINE_DOWNLOAD_COLUMNS.map(column => line[column]),
        line.lower ? line.lower.energy : '', line.upper ? line.upper.energy : '']));

    const controls = createElement('div', { className: 'controls' });
    controls.append(labelled('Wavelength range (nm)', shortestBox, longestBox),
      checkbox(filters, 'onlyToCheck', ' only lines whose levels could not be matched with confidence'),
      app.unitSwitch(() => this.fillTable()), downloadButton);
    const columnChoice = createElement('div', { className: 'controls' });
    columnChoice.append('Extra columns:',
      checkbox(show, 'wavenumber', ' vacuum wavenumber'),
      checkbox(show, 'asPrinted', ' levels as printed in the line table'));

    const codes = app.lines[0].ref_wavelengths;
    const origin = createElement('p', { className: 'note' },
      'From the "Selected wavelengths" section of Blaise &amp; Wyart, which updates the strong-line lists of Reader et al. ' +
      '(NSRDS-NBS 68, 1980): wavelengths corrected, classifications added, some classifications published there for the first time. ' +
      (codes ? `Wavelength sources for this spectrum: ${app.referencesWithCitations(codes)} (hover for citations). `
             : 'The compilation names no separate wavelength source for this spectrum. ') +
      'Level designations come from the level tables.');

    this.summaryLine = createElement('div', { className: 'summary' });
    this.tableBox = createElement('div', { className: 'table-box' });
    container.append(origin, controls, columnChoice, this.summaryLine, this.tableBox);
    this.fillTable();
  },

  // A line needs checking if one of its levels was not found, or the found levels do not reproduce its wavenumber
  needsChecking(line) {
    return line.ritz_minus_obs_cm === '' || Math.abs(line.ritz_minus_obs_cm) > 1;
  },

  fillTable() {
    const shortest = this.filters.shortest === '' ? 0 : Number(this.filters.shortest);
    const longest = this.filters.longest === '' ? Infinity : Number(this.filters.longest);
    const lines = app.lines
      .filter(line => line.wavelength_nm >= shortest && line.wavelength_nm <= longest)
      .filter(line => !this.filters.onlyToCheck || this.needsChecking(line))
      .map(line => {
        const odd = line.odd_level_index === '' ? null : app.levels[line.odd_level_index];
        const even = line.even_level_index === '' ? null : app.levels[line.even_level_index];
        const [lower, upper] = odd && even ? [odd, even].sort((a, b) => a.energy - b.energy) : [null, null];
        return { ...line, lower, upper };
      })
      .sort((a, b) => (this.descending ? -1 : 1) * (a.wavelength_nm - b.wavelength_nm));
    this.shownLines = lines;

    const describe = level => level
      ? `<span class="${level.parity}">${app.formatEnergy(level.energy)}</span> ${escapeHtml(level.config)} ${escapeHtml(level.term)} J=${escapeHtml(level.J_raw)}`
      : '<span class="note">not matched</span>';
    const optional = (shown, html) => (shown ? html : '');
    const rows = lines.map(line => {
      const doubtful = Math.abs(line.ritz_minus_obs_cm) > 1 ? ' <span class="flag" title="level assignment doubtful">!</span>' : '';
      return `<tr>
        <td class="number">${line.wavelength_nm}</td>
        ${optional(this.show.wavenumber, `<td class="number">${line.wavenumber_vac_cm}</td>`)}
        <td>${escapeHtml(line.intensity_raw)}</td>
        <td>${describe(line.lower)}</td>
        <td>${describe(line.upper)}</td>
        <td class="number">${line.ritz_minus_obs_cm}${doubtful}</td>
        ${optional(this.show.asPrinted, `<td>${escapeHtml(line.E_odd_raw)} (J=${escapeHtml(line.J_odd_raw)}), ${escapeHtml(line.E_even_raw)} (J=${escapeHtml(line.J_even_raw)})</td>`)}
      </tr>`;
    }).join('');
    const sortClass = 'sorted' + (this.descending ? ' descending' : '');
    this.tableBox.innerHTML = `<table class="data"><thead><tr>
        <th class="${sortClass}" title="in air above 200 nm, in vacuum below 200 nm">Wavelength (nm)</th>
        ${optional(this.show.wavenumber, '<th>Wavenumber, vacuum (cm⁻¹)</th>')}
        <th>Intensity</th><th>Lower level (${app.unitLabel()})</th><th>Upper level (${app.unitLabel()})</th>
        <th title="energy difference of the matched levels minus the observed vacuum wavenumber">Ritz − observed (cm⁻¹)</th>
        ${optional(this.show.asPrinted, '<th title="odd level, then even level, rounded, as printed next to the line">Levels as printed (odd, even)</th>')}
      </tr></thead><tbody>${rows}</tbody></table>`;
    this.tableBox.querySelector('th').onclick = () => { this.descending = !this.descending; this.fillTable(); };

    const toCheck = app.lines.filter(line => this.needsChecking(line)).length;
    this.summaryLine.textContent = `${lines.length} of ${app.lines.length} selected lines shown; ${toCheck} need checking. ` +
      'The line table prints each line\'s odd and even level rounded to 1 cm⁻¹ with its J; these were matched to the full level list. ' +
      'Wavelengths are in air above 200 nm and in vacuum below; air wavelengths are converted to vacuum wavenumbers with the refractive index of Peck & Reeder (1972).';
  },
});
