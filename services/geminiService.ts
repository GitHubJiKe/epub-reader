import { GoogleGenAI } from "@google/genai";

const getClient = () => {
    // NOTE: In a real production app, you might proxy this through a backend 
    // to keep the key hidden, or force user to input their key.
    // Here we rely on the environment variable as per instructions.
    if (!process.env.API_KEY) {
        throw new Error("API_KEY is not defined in environment variables.");
    }
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
};

export const explainText = async (text: string, context?: string): Promise<string> => {
  try {
    const ai = getClient();
    const prompt = `
    你是一个专业的文学助手。
    请用中文简洁、深刻地解读以下书籍片段。
    如果文本包含生僻词，请解释；如果包含隐喻，请阐述其含义。
    
    文本: "${text}"
    ${context ? `上下文/前文: "${context}"` : ''}
    
    请将解释控制在 150 字以内。
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text || "无法生成解读。";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "连接 AI 服务出错，请检查网络或 API Key。";
  }
};