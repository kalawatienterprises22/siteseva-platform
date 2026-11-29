import "server-only";
import {createHash,createHmac} from "node:crypto";

const bucket="siteseva-daily-report-evidence";
function sha256(value:Buffer|string){return createHash("sha256").update(value).digest("hex");}
function hmac(key:Buffer|string,value:string){return createHmac("sha256",key).update(value).digest();}
export async function neonObjectRequest(method:"PUT"|"GET"|"DELETE",key:string,body?:Buffer,contentType?:string){
 const access=process.env.AWS_ACCESS_KEY_ID,secret=process.env.AWS_SECRET_ACCESS_KEY,endpoint=process.env.AWS_ENDPOINT_URL_S3,region=process.env.AWS_REGION;
 if(!access||!secret||!endpoint||!region)throw new Error("Preview object storage is not configured");
 const base=new URL(endpoint),encodedKey=key.split("/").map(encodeURIComponent).join("/");
 const path=`/${bucket}/${encodedKey}`,url=new URL(path,base.origin),host=url.host;
 const now=new Date(),amzDate=now.toISOString().replace(/[:-]|\.\d{3}/g,""),date=amzDate.slice(0,8);
 const payloadHash=sha256(body??Buffer.alloc(0));
 const headers:Record<string,string>={"host":host,"x-amz-content-sha256":payloadHash,"x-amz-date":amzDate};
 if(contentType)headers["content-type"]=contentType;
 const signedHeaders=Object.keys(headers).sort().join(";");
 const canonicalHeaders=Object.keys(headers).sort().map(k=>k+":"+headers[k].trim()+"\n").join("");
 const canonicalRequest=[method,path,"",canonicalHeaders,signedHeaders,payloadHash].join("\n");
 const scope=`${date}/${region}/s3/aws4_request`;
 const stringToSign=["AWS4-HMAC-SHA256",amzDate,scope,sha256(canonicalRequest)].join("\n");
 const kDate=hmac("AWS4"+secret,date),kRegion=hmac(kDate,region),kService=hmac(kRegion,"s3"),kSigning=hmac(kService,"aws4_request");
 const signature=createHmac("sha256",kSigning).update(stringToSign).digest("hex");
 headers.authorization=`AWS4-HMAC-SHA256 Credential=${access}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
 const response=await fetch(url,{method,headers,body:method==="PUT"?new Uint8Array(body??Buffer.alloc(0)):undefined,cache:"no-store"});
 return response;
}
