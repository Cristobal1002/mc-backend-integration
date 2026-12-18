const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const toNumber = (value, fallback = 0) => {
    const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const normalizeText = (text) =>
    (text ?? '')
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

const collectErrorTexts = (error) => {
    const chunks = [];
    const push = (value) => {
        if (!value) return;
        if (typeof value === 'string') chunks.push(value);
        else if (Array.isArray(value)) value.forEach(push);
        else if (typeof value === 'object') {
            push(value.Message);
            push(value.message);
            push(value.Code);
            push(value.code);
            push(value.Detail);
            push(value.detail);
            push(value.Errors);
            push(value.errors);
            push(value.upstreamMessage);
            push(value.upstreamResponse);
            push(value.data);
        }
    };

    push(error?.message);
    push(error?.data);
    push(error?.response?.data);
    return chunks.join(' | ');
};

export const isAmountMismatchError = (error) => {
    const text = normalizeText(collectErrorTexts(error));
    return (
        text.includes('invalid_total_payments') ||
        text.includes('total payments must be equal') ||
        text.includes('total invoice calculated is') ||
        text.includes('total purchase calculated is')
    );
};

/**
 * Siigo informa el total esperado en el mensaje:
 * "The total payments must be equal to the total invoice. The total invoice calculated is 85900"
 * "The total payments must be equal to the total purchase. The total purchase calculated is 893"
 */
export const parseSiigoExpectedTotal = (error) => {
    const text = collectErrorTexts(error);
    const match = text.match(/total\s+(?:invoice|purchase)\s+calculated\s+is\s+(-?\d+(?:[.,]\d+)?)/i);
    if (!match) return null;
    const parsed = toNumber(match[1], NaN);
    return Number.isFinite(parsed) ? round2(parsed) : null;
};

export const sumPayments = (payments = []) =>
    round2(
        (Array.isArray(payments) ? payments : []).reduce(
            (sum, payment) => sum + toNumber(payment?.value, 0),
            0
        )
    );

/**
 * Ajusta únicamente el último medio de pago para que la suma coincida
 * con el total que Siigo calculó. No toca ítems ni el resto del body.
 */
export const adjustPaymentsToTotal = (payments = [], expectedTotal) => {
    const list = (Array.isArray(payments) ? payments : []).map((payment) => ({ ...payment }));
    if (list.length === 0) return list;

    const current = sumPayments(list);
    const target = round2(expectedTotal);
    const diff = round2(target - current);
    if (diff === 0) return list;

    const last = list[list.length - 1];
    const nextValue = round2(toNumber(last.value, 0) + diff);
    if (nextValue < 0) {
        throw new Error('El ajuste de centavos dejaría un pago negativo');
    }
    last.value = nextValue;
    return list;
};

/**
 * Si Siigo rechazó por diferencia de monto, toma el total que él devolvió
 * en el error y, si el descuadre cabe en el margen, corrige solo el pago.
 */
export const tryBuildAdjustedSiigoBody = ({ error, siigoBody, margin }) => {
    const allowedMargin = toNumber(margin, 0);
    if (allowedMargin <= 0) return null;
    if (!isAmountMismatchError(error)) return null;
    if (!siigoBody || !Array.isArray(siigoBody.payments) || siigoBody.payments.length === 0) {
        return null;
    }

    const expectedTotal = parseSiigoExpectedTotal(error);
    if (expectedTotal == null) return null;

    const paymentsTotal = sumPayments(siigoBody.payments);
    const difference = round2(Math.abs(paymentsTotal - expectedTotal));

    if (difference === 0 || difference > allowedMargin) {
        return null;
    }

    return {
        difference,
        expectedTotal,
        paymentsTotal,
        siigoBody: {
            ...siigoBody,
            payments: adjustPaymentsToTotal(siigoBody.payments, expectedTotal),
        },
    };
};
