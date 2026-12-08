import crypto from 'crypto';
import prisma from '../config/prisma.js';

// POST /api/pagamentos/pix -> Cria Compra + Pagamento PENDENTE
export async function criarCobrancaPix(req, res, next) {
  try {
    const { usuarioId, valorCentavos } = req.body;

    if (!usuarioId) {
      return res.status(400).json({ erro: 'Usuário é obrigatório.' });
    }

    const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } });
    if (!usuario) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    const valorUnitario = usuario.tipo === 'VISITANTE' ? 1600 : 710;
    const valorNumerico = Number(valorCentavos);

    if (!valorNumerico || valorNumerico < valorUnitario || valorNumerico % valorUnitario !== 0) {
      return res.status(400).json({
        erro: `O valor da recarga deve ser um múltiplo de ${(valorUnitario / 100).toLocaleString(
          'pt-BR',
          { style: 'currency', currency: 'BRL' }
        )}.`,
      });
    }

    const expiraEm = new Date(Date.now() + 15 * 60 * 1000);
    const idExterno = `SIM_${crypto.randomUUID()}`;
    const pixCopiaECola = `00020126580014br.gov.bcb.pix0136${idExterno}5204000053039865406${(
      valorNumerico / 100
    ).toFixed(2)}5802BR5913REFE UFABC6009SAO PAULO62070503***6304ABCD`;

    const compra = await prisma.compra.create({
      data: {
        usuarioId,
        tipo: 'RECARGA_CREDITO',
        valorCentavos: valorNumerico,
        status: 'PENDENTE',
        expiraEm,
        pagamentos: {
          create: {
            provedor: 'SIMULADO',
            idExterno,
            metodo: 'PIX',
            status: 'PENDENTE',
            valorCentavos: valorNumerico,
            pixCopiaECola,
            expiraEm,
            simulado: true,
          },
        },
      },
      include: {
        pagamentos: true,
      },
    });

    const pagamento = compra.pagamentos[0];

    return res.status(201).json({
      compraId: compra.id,
      pagamentoId: pagamento.id,
      tipo: compra.tipo,
      valorCentavos: pagamento.valorCentavos,
      pixCopiaECola: pagamento.pixCopiaECola,
      status: pagamento.status,
    });
  } catch (error) {
    next(error);
  }
}

// POST /api/pagamentos/:pagamentoId/simular-confirmacao -> Confirma Pix e credita saldo
export async function simularConfirmacaoPix(req, res, next) {
  try {
    const { pagamentoId } = req.params;

    const pagamento = await prisma.pagamento.findUnique({
      where: { id: pagamentoId },
      include: { compra: true },
    });

    if (!pagamento) {
      return res.status(404).json({ erro: 'Pagamento não encontrado.' });
    }

    if (pagamento.status === 'CONFIRMADO') {
      return res.json({ mensagem: 'Pagamento já confirmado.', status: 'CONFIRMADO' });
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const agora = new Date();

      await tx.pagamento.update({
        where: { id: pagamento.id },
        data: { status: 'CONFIRMADO', confirmadoEm: agora },
      });

      await tx.compra.update({
        where: { id: pagamento.compraId },
        data: { status: 'PAGA', pagaEm: agora },
      });

      const conta = await tx.contaCredito.upsert({
        where: { usuarioId: pagamento.compra.usuarioId },
        update: { saldoCentavos: { increment: pagamento.valorCentavos } },
        create: {
          usuarioId: pagamento.compra.usuarioId,
          saldoCentavos: pagamento.valorCentavos,
        },
      });

      await tx.movimentacao.create({
        data: {
          contaId: conta.id,
          tipo: 'CREDITO_RECARGA',
          valorCentavos: pagamento.valorCentavos,
          saldoAposCentavos: conta.saldoCentavos,
          compraId: pagamento.compraId,
          descricao: 'Recarga via Pix (Simulado)',
        },
      });

      return { saldoCentavos: conta.saldoCentavos };
    });

    return res.json({
      mensagem: 'Pagamento Pix confirmado com sucesso!',
      status: 'CONFIRMADO',
      ...resultado,
    });
  } catch (error) {
    next(error);
  }
}