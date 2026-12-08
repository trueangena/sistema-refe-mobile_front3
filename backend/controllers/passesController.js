import crypto from 'crypto';
import prisma from '../config/prisma.js';

function gerarCodigoToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 8; i++) {
    token += chars[crypto.randomInt(0, chars.length)];
  }
  return token;
}

// POST /api/passes/gerar -> Debita R$ 7,10 (estudante) ou R$ 16,00 (visitante) e gera 1 token
export async function gerarTokenRefeicao(req, res, next) {
  try {
    const { usuarioId } = req.body;

    if (!usuarioId) {
      return res.status(400).json({ erro: 'ID do usuário é obrigatório.' });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: usuarioId },
    });

    if (!usuario) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    const valorRefeicao = usuario.tipo === 'VISITANTE' ? 1600 : 710;
    const valorFormatado = (valorRefeicao / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

    const conta = await prisma.contaCredito.findUnique({
      where: { usuarioId },
    });

    if (!conta || conta.saldoCentavos < valorRefeicao) {
      return res.status(400).json({
        erro: `Saldo insuficiente. É necessário ter pelo menos ${valorFormatado} para gerar um token.`,
      });
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const contaAtualizada = await tx.contaCredito.update({
        where: { id: conta.id },
        data: { saldoCentavos: { decrement: valorRefeicao } },
      });

      await tx.movimentacao.create({
        data: {
          contaId: conta.id,
          tipo: 'AJUSTE_MANUAL',
          valorCentavos: -valorRefeicao,
          saldoAposCentavos: contaAtualizada.saldoCentavos,
          descricao: `Geração de token de refeição (${valorFormatado})`,
        },
      });

      const compraToken = await tx.compra.create({
        data: {
          usuarioId,
          tipo: 'REFEICAO_VISITANTE',
          valorCentavos: valorRefeicao,
          status: 'PAGA',
          pagaEm: new Date(),
        },
      });

      const passe = await tx.passe.create({
        data: {
          compraId: compraToken.id,
          usuarioId,
          senha: gerarCodigoToken(),
          status: 'ATIVO',
          expiraEm: new Date(Date.now() + 4 * 60 * 60 * 1000),
        },
      });

      return { passe, saldoCentavos: contaAtualizada.saldoCentavos };
    });

    return res.status(201).json(resultado);
  } catch (error) {
    next(error);
  }
}