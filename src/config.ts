export type Config = {
  databaseUrl: string;
  partnerApiKey: string;
  gatewayMode: string;
  gatewayDelayScale: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida');

  const gatewayDelayScale = Number(env.GATEWAY_DELAY_SCALE || '1');
  if (!Number.isFinite(gatewayDelayScale) || gatewayDelayScale < 0) {
    throw new Error('GATEWAY_DELAY_SCALE inválida');
  }

  return {
    databaseUrl,
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-partner-key',
    gatewayMode: env.GATEWAY_MODE || 'simulated',
    gatewayDelayScale,
  };
}
