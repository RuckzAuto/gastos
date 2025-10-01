// Configuração do Servidor Node.js e Banco de Dados PostgreSQL (Supabase)
const express = require('express');
const { Client } = require('pg');
const path = require('path');
const os = require('os'); // Módulo para obter informações do sistema, incluindo IP

const app = express();
// Define a porta do servidor.
const PORT = process.env.PORT || 3000; 

// ====================================================================
// CONFIGURAÇÃO DO SUPABASE (POSTGRESQL)
// ====================================================================
// ATENÇÃO: A senha 'Ruckz777!' foi inserida diretamente na URL.
const SUPABASE_URL = 'postgresql://postgres.tdyobcvkqqbhxwfdznps:Ruckz777!@aws-1-sa-east-1.pooler.supabase.com:6543/postgres';

// Inicializa o cliente PostgreSQL
const db = new Client({
    connectionString: SUPABASE_URL,
});

// Flag para rastrear o status de conexão
db.connected = false;

// Função para conectar ao banco de dados e garantir que a tabela exista
async function connectAndSetupDB() {
    try {
        await db.connect();
        db.connected = true; // Define a flag de sucesso
        console.log('Conectado ao banco de dados Supabase (PostgreSQL) com sucesso.');

        // Comando SQL para criar a tabela 'transactions' se ela não existir
        // CORREÇÃO: Removida a repetição da palavra 'DATE' na declaração da coluna 'date'.
        const createTableQuery = `
            CREATE TABLE IF NOT EXISTS transactions (
                id SERIAL PRIMARY KEY,        -- ID auto-incrementável
                type VARCHAR(50) NOT NULL,   -- 'Receita' ou 'Despesa'
                category VARCHAR(255) NOT NULL, -- Categoria da transação
                amount NUMERIC(10, 2) NOT NULL, -- Valor, garantindo 2 casas decimais
                date DATE NOT NULL            -- Data (Corrigido para apenas uma declaração de tipo)
            );
        `;
        await db.query(createTableQuery);
        console.log('Tabela "transactions" verificada/criada com sucesso no Supabase.');
        
        console.log('API e Banco de Dados prontos para receber requisições do frontend!');


    } catch (err) {
        db.connected = false; // Define a flag de falha
        console.error('Erro fatal ao conectar ou configurar o banco de dados:', err.message);
        // Não é necessário reconectar, o Express cuida disso nas rotas.
    }
}

// Inicia a conexão e configuração do banco de dados
connectAndSetupDB();

// ====================================================================
// MIDDLEWARES E ROTAS
// ====================================================================

// Middleware para processar JSON
app.use(express.json());

// Rota POST para adicionar uma nova transação
app.post('/api/transaction', async (req, res) => {
    if (!db.connected) {
        if (!db._connecting) await connectAndSetupDB(); 
        if (!db.connected) return res.status(503).json({ error: 'Serviço de banco de dados indisponível. Verifique o console.' });
    }

    const { type, category, amount, date } = req.body; 

    if (!type || !category || !amount || !date) {
        return res.status(400).json({ error: 'Todos os campos são obrigatórios.' });
    }

    try {
        const sql = 'INSERT INTO transactions (type, category, amount, date) VALUES ($1, $2, $3, $4) RETURNING id';
        const values = [type, category, parseFloat(amount), date];
        
        const result = await db.query(sql, values);

        res.status(201).json({ 
            message: 'Transação adicionada com sucesso!', 
            id: result.rows[0].id 
        });
    } catch (err) {
        console.error('Erro ao inserir transação (Supabase):', err.message);
        res.status(500).json({ error: 'Erro interno ao salvar a transação.' });
    }
});

// Rota PUT para editar uma transação existente
app.put('/api/transaction/:id', async (req, res) => {
    if (!db.connected) {
        if (!db._connecting) await connectAndSetupDB(); 
        if (!db.connected) return res.status(503).json({ error: 'Serviço de banco de dados indisponível.' });
    }

    const { id } = req.params;
    const { type, category, amount, date } = req.body;

    if (!type || !category || !amount || !date) {
        return res.status(400).json({ error: 'Todos os campos são obrigatórios.' });
    }

    try {
        const sql = 'UPDATE transactions SET type = $1, category = $2, amount = $3, date = $4 WHERE id = $5 RETURNING id';
        const values = [type, category, parseFloat(amount), date, id];
        
        const result = await db.query(sql, values);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Transação não encontrada.' });
        }

        res.status(200).json({ message: 'Transação atualizada com sucesso!' });
    } catch (err) {
        console.error('Erro ao editar transação (Supabase):', err.message);
        res.status(500).json({ error: 'Erro interno ao atualizar a transação.' });
    }
});

// Rota DELETE para excluir uma transação
app.delete('/api/transaction/:id', async (req, res) => {
    if (!db.connected) {
        if (!db._connecting) await connectAndSetupDB(); 
        if (!db.connected) return res.status(503).json({ error: 'Serviço de banco de dados indisponível.' });
    }

    const { id } = req.params;

    try {
        const sql = 'DELETE FROM transactions WHERE id = $1';
        const result = await db.query(sql, [id]);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Transação não encontrada.' });
        }

        res.status(200).json({ message: 'Transação excluída com sucesso!' });
    } catch (err) {
        console.error('Erro ao excluir transação (Supabase):', err.message);
        res.status(500).json({ error: 'Erro interno ao excluir a transação.' });
    }
});

// Rota GET para obter o resumo financeiro mensal
app.get('/api/summary/:year/:month', async (req, res) => {
    if (!db.connected) {
        if (!db._connecting) await connectAndSetupDB(); 
        if (!db.connected) return res.status(503).json({ error: 'Serviço de banco de dados indisponível. Verifique o console.' });
    }

    const { year, month } = req.params;
    const { startDate, endDate } = getDateRange(parseInt(year), parseInt(month));

    try {
        const sql = `
            SELECT type, SUM(amount) as total
            FROM transactions
            WHERE date >= $1 AND date < $2 
            GROUP BY type
        `;

        const result = await db.query(sql, [startDate, endDate]);
        const rows = result.rows;

        let summary = { Receita: 0, Despesa: 0, Saldo: 0 };

        rows.forEach(row => {
            summary[row.type] = parseFloat(row.total);
        });

        summary.Saldo = summary.Receita - summary.Despesa;

        res.json(summary);
    } catch (err) {
        console.error('Erro ao buscar resumo (Supabase):', err.message);
        res.status(500).json({ error: 'Erro interno ao buscar resumo.' });
    }
});

// Rota GET para obter todas as transações (para listagem)
app.get('/api/transactions/:year/:month', async (req, res) => {
    if (!db.connected) {
        if (!db._connecting) await connectAndSetupDB(); 
        if (!db.connected) return res.status(503).json({ error: 'Serviço de banco de dados indisponível. Verifique o console.' });
    }

    const { year, month } = req.params;
    const { startDate, endDate } = getDateRange(parseInt(year), parseInt(month));

    try {
        const sql = `
            SELECT id, type, category, amount, date
            FROM transactions
            WHERE date >= $1 AND date < $2
            ORDER BY date DESC
        `;
        const result = await db.query(sql, [startDate, endDate]);
        
        const formattedTransactions = result.rows.map(t => ({
            ...t,
            amount: parseFloat(t.amount)
        }));

        res.json(formattedTransactions);
    } catch (err) {
        console.error('Erro ao buscar transações (Supabase):', err.message);
        res.status(500).json({ error: 'Erro interno ao buscar transações.' });
    }
});

// Função utilitária para calcular o intervalo de datas (início e fim do mês)
const getDateRange = (year, month) => {
    const paddedMonth = String(month).padStart(2, '0');
    const startDate = `${year}-${paddedMonth}-01`;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const paddedNextMonth = String(nextMonth).padStart(2, '0');
    const endDate = `${nextYear}-${paddedNextMonth}-01`;
    
    return { startDate, endDate };
};

// Servir o arquivo frontend (index.html)
app.use(express.static(path.join(__dirname)));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Função para encontrar o IP da máquina na rede local
function getLocalIpAddress() {
    const interfaces = os.networkInterfaces();
    for (const name in interfaces) {
        const networkInterface = interfaces[name];
        for (const iface of networkInterface) {
            if (iface.family === 'IPv4' && !iface.internal && (iface.address.startsWith('192.168.') || iface.address.startsWith('10.'))) {
                return iface.address;
            }
        }
    }
    return 'localhost';
}

// Inicia o servidor, escutando em '0.0.0.0' para permitir acesso externo/em rede.
app.listen(PORT, '0.0.0.0', () => {
    console.log(`\nServidor rodando e acessível em todas as interfaces na porta: ${PORT}`);

    const ipAddress = getLocalIpAddress();
    
    if (ipAddress !== 'localhost') {
        console.log('\n🔗 O SEU LINK DE ACESSO NA REDE É:');
        console.log(`\x1b[32mhttp://${ipAddress}:${PORT}\x1b[0m`); 
    } else {
        console.log('Não foi possível identificar seu IP de rede local. Acesse via:');
        console.log(`\x1b[33mhttp://localhost:${PORT}\x1b[0m`); 
    }
});
