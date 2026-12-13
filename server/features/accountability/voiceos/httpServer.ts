import express from 'express';
import {mountMcpEndpoint} from './httpEndpoint';
// Optional local bridge. Deployed users can connect to the website's /mcp directly.
const app=express();app.use(express.json());mountMcpEndpoint(app);
const port=Number(process.env.MCP_PORT||3002);
app.listen(port,'127.0.0.1',()=>console.error(`Motion MCP URL http://127.0.0.1:${port}/mcp`));
