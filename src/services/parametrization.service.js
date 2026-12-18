import axios from "axios";
import {CustomError, handleServiceError} from "../errors/index.js";
import {model} from "../models/index.js";

export const getParametrizationData = async () => {
    try {
        const paramData = await model.ParametrizationModel.findAll()
        const data = paramData.map((row) => {
            const plain = row.get({ plain: true });
            return {
                ...plain,
                amount_difference_margin: Number(plain.amount_difference_margin ?? 0),
            };
        });
        return {data}
    } catch (error) {
        console.error("Error obteniendo la parametrizacion:", error);
        handleServiceError(error)
    }
}

export const updateParametrizationData = async (data) => {
    try {
        const { type, key, value } = data;
        if (!type || !key || value === undefined) {
            throw new CustomError({
                message: 'Faltan parametros requeridos',
                code: 401,
                data: null,
            });
        }

        const allowedKeys = [
            'is_active',
            'calculate_payment',
            'tax_included_in_calculation',
            'tax_included',
            'amount_difference_margin',
        ];
        if (!allowedKeys.includes(key)) {
            throw new CustomError({
                message: `Parámetro no permitido: ${key}`,
                code: 400,
                data: null,
            });
        }

        let nextValue = value;
        if (key === 'amount_difference_margin') {
            const parsed = Number(value);
            if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
                throw new CustomError({
                    message: 'El margen de diferencia debe ser un número entre 0 y 1000',
                    code: 400,
                    data: null,
                });
            }
            nextValue = Math.round(parsed * 100) / 100;
        }

        const param = await model.ParametrizationModel.findOne({
            where: {type}
        })
        param.set(key, nextValue)
        await param.save()
        return {data: param}

    } catch (error) {
        console.error("Error actualizando la parametrizacion:", error);
        handleServiceError(error)
    }
}