import { sequelize } from '../database/index.js';

/**
 * Asegura columnas nuevas sin hacer sync({ alter: true }) de todo el esquema.
 */
export const ensureParametrizationColumns = async () => {
    await sequelize.query(`
        ALTER TABLE parametrization
        ADD COLUMN IF NOT EXISTS amount_difference_margin NUMERIC(10, 2) NOT NULL DEFAULT 0;
    `);
};
