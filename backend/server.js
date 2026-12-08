import 'dotenv/config';

import 'dotenv/config';
console.log('JWT_SECRET carregado:', process.env.JWT_SECRET);
console.log('DATABASE_URL carregado:', !!process.env.DATABASE_URL);


import app from './app.js';
import './config/mqtt.js';

const PORT = process.env.PORT || 3000;

app.listen(PORT, ()=>{
    console.log(`Servidor rodando na porta ${PORT}`)
});