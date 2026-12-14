export const environment = {
  production: false,
  apiUrl: 'http://localhost:5177/api',
  appName: 'ratodelivraria',
  // Doação via Pix estático: o QR é gerado no navegador, sem intermediário.
  pix: {
    key: '+5546988267525',
    name: 'RATODELIVRARIA',
    city: 'CURITIBA',
  },
  // Cobrança por busca. Desligado: buscar é de graça para todo mundo, então o
  // site não exibe saldo nem custo em créditos. Precisa casar com `Credits:Enabled` do backend.
  creditsEnabled: false,
};