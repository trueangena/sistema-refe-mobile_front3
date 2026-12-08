import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { jwtConfig } from '../config/jwt.js';

export async function cadastrar(req, res, next) {
  try {
    const { nome, email, matricula, senha, tipo } = req.body;

    if (!nome || !email || !senha) {
      return res.status(400).json({ erro: 'Nome, e-mail e senha são obrigatórios.' });
    }

    const tipoUsuario = tipo === 'VISITANTE' ? 'VISITANTE' : 'ESTUDANTE';

    if (tipoUsuario === 'ESTUDANTE' && !matricula?.trim()) {
      return res.status(400).json({ erro: 'A matrícula (RA) é obrigatória para estudantes.' });
    }

    const existente = await prisma.usuario.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (existente) {
      return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });
    }

    if (tipoUsuario === 'ESTUDANTE') {
      const matriculaEmUso = await prisma.usuario.findFirst({
        where: { matricula: matricula.trim() },
      });
      if (matriculaEmUso) {
        return res.status(409).json({ erro: 'Esta matrícula já está cadastrada.' });
      }
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    const usuario = await prisma.usuario.create({
      data: {
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        matricula: tipoUsuario === 'ESTUDANTE' ? matricula.trim() : null,
        tipo: tipoUsuario,
        senhaHash,
        conta: {
          create: {
            saldoCentavos: 0,
          },
        },
      },
      select: {
        id: true,
        nome: true,
        email: true,
        tipo: true,
        matricula: true,
      },
    });

    const token = jwt.sign(
      { id: usuario.id, tipo: usuario.tipo },
      jwtConfig.secret,
      { expiresIn: jwtConfig.expiresIn }
    );

    return res.status(201).json({ token, usuario });
  } catch (error) {
    next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { email, senha } = req.body;

    if (!email || !senha) {
      return res.status(400).json({ erro: 'Informe e-mail e senha.' });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { email },
    });

    if (!usuario || !usuario.senhaHash) {
      return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });
    }

    const senhaValida = await bcrypt.compare(senha, usuario.senhaHash);
    if (!senhaValida) {
      return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });
    }

    const token = jwt.sign(
      { id: usuario.id, tipo: usuario.tipo },
      jwtConfig.secret,
      { expiresIn: jwtConfig.expiresIn }
    );

    return res.json({
      token,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        tipo: usuario.tipo,
        matricula: usuario.matricula,
      },
    });
  } catch (error) {
    next(error);
  }
}