export type Config = {
  databaseUrl: string;
  partnerApiKey: string;
  gatewayMode: 'simulated';
  gatewayDelayScale: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida');

  const gatewayDelayScale = Number(env.GATEWAY_DELAY_SCALE || '1');
  if (!Number.isFinite(gatewayDelayScale) || gatewayDelayScale < 0) {
    throw new Error('GATEWAY_DELAY_SCALE inválida');
  }

  const gatewayMode = env.GATEWAY_MODE || 'simulated';
  if (gatewayMode !== 'simulated') {
    throw new Error(`GATEWAY_MODE inválido: "${gatewayMode}". O único modo disponível é "simulated".`);
  }

  return {
    databaseUrl,
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-partner-key',
    gatewayMode,
    gatewayDelayScale,
  };
}
