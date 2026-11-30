const db = require('../config/db');
const { normalizarDocumento, SQL_DOCUMENTO } = require('../lib/titularDatos');
const obtenerTitulares = (req, res) => {
  db.query('SELECT * FROM titulares ORDER BY titular_creado_en DESC', (err, results) => { if (err) return res.status(500).json({ mensaje: 'Error' }); res.json(results); });
};
const buscarPorDni = (req, res) => {
  db.query(`SELECT * FROM titulares WHERE ${SQL_DOCUMENTO} = ?`, [normalizarDocumento(req.params.dni)], (err, results) => {
    if (err) return res.status(500).json({ mensaje: 'Error' });
    if (results.length === 0) return res.status(404).json({ mensaje: 'No encontrado' });
    res.json(results[0]);
  });
};
const buscarPorId = (req, res) => {
  db.query('SELECT * FROM titulares WHERE titular_id = ?', [req.params.id], (err, results) => {
    if (err) return res.status(500).json({ mensaje: 'Error' });
    if (results.length === 0) return res.status(404).json({ mensaje: 'No encontrado' });
    res.json(results[0]);
  });
};
module.exports = { obtenerTitulares, buscarPorDni, buscarPorId };
