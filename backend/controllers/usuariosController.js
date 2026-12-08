import prisma from '../config/prisma.js';

export async function buscarHomeUsuario(req, res, next) {
  try {
    const { id } = req.params;

    const usuario = await prisma.usuario.findUnique({
      where: { id },
      select: {
        id: true,
        nome: true,
        tipo: true,
        matricula: true,
        conta: {
          select: {
            saldoCentavos: true,
            movimentacoes: {
              select: {
                id: true,
                tipo: true,
                valorCentavos: true,
                descricao: true,
                criadoEm: true,
              },
              orderBy: { criadoEm: 'desc' },
              take: 5,
            },
          },
        },
        carteirinhas: {
          where: { status: 'ATIVA' },
          select: {
            uidRfid: true,
            status: true,
          },
          take: 1,
        },
        passes: {
          where: {
            status: 'ATIVO',
            expiraEm: { gt: new Date() },
          },
          select: {
            id: true,
            senha: true,
            expiraEm: true,
          },
          orderBy: { criadoEm: 'desc' },
        },
      },
    });

    if (!usuario) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    const valorUnitarioCentavos = usuario.tipo === 'VISITANTE' ? 1600 : 710;
    const saldoCentavos = usuario.conta?.saldoCentavos ?? 0;
    const refeicoesDisponiveis = Math.floor(saldoCentavos / valorUnitarioCentavos);

    return res.json({
      id: usuario.id,
      nome: usuario.nome,
      tipo: usuario.tipo,
      matricula: usuario.matricula,
      valorUnitarioCentavos,
      saldoCentavos,
      refeicoesDisponiveis,
      saldoFormatado: (saldoCentavos / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }),
      carteirinhaAtiva: usuario.carteirinhas[0] || null,
      passesAtivos: usuario.passes || [],
      movimentacoes: usuario.conta?.movimentacoes || [],
    });
  } catch (error) {
    next(error);
  }
}