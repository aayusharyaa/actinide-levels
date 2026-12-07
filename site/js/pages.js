/*
 * "Downloads" and "About & citation" tabs: text pages.
 */

const SITE_ADDRESS = 'https://aayusharyaa.github.io/actinide-levels/';
const BLAISE_WYART = 'J. Blaise and J.-F. Wyart, Energy Levels and Atomic Spectra of Actinides, International Tables of Selected Constants, Vol. 20, Paris (1992)';

const LEVEL_FILE_COLUMNS = [   // [column, meaning]
  ['source', 'key of the source in sources.csv'],
  ['E_cm', 'energy in cm⁻¹'],
  ['E_raw', 'energy exactly as printed'],
  ['E_flag', '? = questionable, () = in brackets in the original'],
  ['J_raw', 'J as printed'],
  ['J', 'J as a number (empty if the original gives a range or alternatives)'],
  ['stat_weight', '2J+1 (the mean over the possibilities when J is ambiguous)'],
  ['config, term', 'designation as printed'],
  ['lande_g, lande_g_raw', 'Landé g-factor (number / as printed)'],
  ['isotope_shift_raw', 'isotope shift ΔT in 10⁻³ cm⁻¹, for the isotope pair given in the original'],
  ['hfs_W, hfs_A, hfs_B', 'hyperfine constants in 10⁻³ cm⁻¹, as in the original table for that spectrum'],
  ['component_1, component_2', 'leading eigenvector components'],
  ['ref_discovery, ref_identification', 'reference codes; the citations are in the references files'],
  ['note', 'remarks added during the conversion (corrections, ambiguities)'],
  ['source_file', 'the page of the HTML edition the row comes from'],
];

app.addTab('downloads', {
  render(container) {
    const file = app.summary.file;
    const folder = 'data/blaise_wyart_1992/';
    const item = (path, description) => `<li><a href="${path}" download>${path.split('/').slice(-2).join('/')}</a>: ${description}</li>`;
    const thisSpectrum = [
      app.summary.n_levels ? item(`${folder}levels/${file}.csv`, `${app.summary.n_levels} levels`) : '',
      app.summary.n_lines ? item(`${folder}lines/${file}.csv`, `${app.summary.n_lines} selected lines`) : '',
      Object.keys(app.spectrum.references).length ? item(`${folder}references/${file}.csv`, 'reference codes and their citations') : '',
      item(`json/spectra/${file}.json`, 'all of the above in one JSON file (as used by this site)'),
    ].join('');
    const everything = [
      item(folder + 'all_levels.csv', 'all levels of all spectra'),
      item(folder + 'all_lines.csv', 'all selected lines'),
      item(folder + 'lowest_configuration_levels.csv', 'Introduction, Table I: lowest level of each configuration (observed or estimated)'),
      item(folder + 'ionization_limits.csv', 'ionization limits given in Table I'),
    ].join('');
    const columnRows = LEVEL_FILE_COLUMNS.map(([column, meaning]) => `<tr><td><code>${column}</code></td><td>${meaning}</td></tr>`).join('');

    container.innerHTML = `<div class="panel prose">
      <h2>This spectrum (${app.spectrum.spectrum})</h2>
      <ul>${thisSpectrum}</ul>
      <h2>Blaise &amp; Wyart (1992), all spectra</h2>
      <ul>${everything}</ul>
      <h2>Sources</h2>
      <ul>${item('data/sources.csv', 'one row per source (citation, DOI, ADS bibcode); the <code>source</code> column of every file refers to it')}</ul>
      <p>Or get everything at once: <code>git clone https://github.com/aayusharyaa/actinide-levels</code></p>
      <h2>Columns of the level files</h2>
      <table class="columns-explained">${columnRows}</table>
    </div>`;
  },
});

app.addTab('about', {
  render(container) {
    const today = new Date().toISOString().slice(0, 10);
    const sources = Object.values(app.sources).map(source => `<li><b>${escapeHtml(source.short)}</b>: ${escapeHtml(source.citation)}` +
      (source.doi ? ', doi:' + escapeHtml(source.doi) : '') +
      (source.notes ? `<br><span class="note">${escapeHtml(source.notes)}</span>` : '') + '</li>').join('');

    container.innerHTML = `<div class="panel prose">
      <h2>What this is</h2>
      <p>A browser for experimental energy levels and spectra of actinide atoms and ions. Its core is the complete compilation of
      <b>J. Blaise and J.-F. Wyart, <i>Energy Levels and Atomic Spectra of Actinides</i></b> (International Tables of Selected Constants,
      vol. 20, Paris, 1992), converted from the HTML edition formerly hosted by the Laboratoire Aimé Cotton (Orsay).
      Measurements published after the compilation are added as separate sources; nothing overwrites the Blaise &amp; Wyart values,
      and every row says where it comes from.</p>
      <p>About 38% of the levels in Blaise &amp; Wyart carry an unpublished discovery reference ("unp." codes): for those levels the
      compilation itself is the primary publication.</p>

      <h2>How to cite</h2>
      <p>Cite the source of the values you use. For the compilation:</p>
      <p><code>${BLAISE_WYART}</code></p>
      <p>and, where relevant, the original papers given by the reference codes. Please also say where you obtained the data, e.g.
      <i>"accessed via Actinide Levels, ${SITE_ADDRESS} (${today})"</i>.</p>

      <h2>Sources</h2>
      <ul>${sources}</ul>

      <h2>Caveats</h2>
      <ul>
        <li>Blaise &amp; Wyart is a snapshot of experimental knowledge up to the 1990s; newer measurements exist for several spectra.</li>
        <li>Partition functions computed from these lists are lower limits; unobserved levels are missing.</li>
        <li>Some level designations in the original are tentative; parity is that of the table a level appears in.</li>
        <li>Obvious typographic slips in the HTML edition were corrected during the conversion and are flagged in the <code>note</code> column.</li>
      </ul>

      <h2>Contact</h2>
      <p>Corrections, additions or requests from rights holders: please open an issue on
      <a href="https://github.com/aayusharyaa/actinide-levels/issues">GitHub</a> or write to the maintainer,
      <a href="https://aayusharya.gitlab.io">Aayush Arya</a>.</p>
    </div>`;
  },
});
