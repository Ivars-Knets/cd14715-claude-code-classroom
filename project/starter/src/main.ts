import * as dotenv from 'dotenv';
import fs, { writeFile } from 'fs';
import ora from 'ora';
import { CodeReviewOrchestrator } from './orchestrator.js';
import { ReportGenerator } from './utils/report-generator.js';
import { ReviewReport } from './types/report-types.js';

// Load environment variables
dotenv.config();



function generateReportName(owner: string, repo: string, prNum: number){
  const d = new Date();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hour = d.getHours();
  const minute = d.getMinutes();
  const keepTwoDigits = (val: number):String => ((val < 10 ? '0':'') + val);  
  const timestamp = 
    d.getFullYear() +'-'+ keepTwoDigits(month) +'-'+ keepTwoDigits(day) +'--'+ keepTwoDigits(hour) +'-'+ keepTwoDigits(minute);
  return (owner + "__" + repo + "__" + prNum + "__" + timestamp);    
}

function inputValidation(owner: string|undefined, repo: string|undefined, prStr: string|undefined): {state:boolean, owner?: string, repo?: string, prNum?: number} {
  console.info('Inputs : \n  Repository Owner -', owner, '\n  Repository Name -', repo, '\n  Pull request number -', prStr);
  const inputValidationSpinner = ora('Validation ...').start();

  const prNum :number = Number(prStr);
  // Validate command line arguments
    if ( typeof owner === "undefined" || typeof repo === "undefined" || typeof prStr === "undefined" ) {
      let definedValuesCount = 3;
      typeof owner === "undefined" ? definedValuesCount-- : null;
      typeof repo === "undefined" ? definedValuesCount-- : null;
      typeof prStr === "undefined" ? definedValuesCount-- : null;
      inputValidationSpinner.fail(`Input Validation Error: Missing inputs. Received ${definedValuesCount} input values, expected 3 input values in a space separated list - "Repo Owner", "Repo Name", "PR number".`);
      return {state: false};
    }
    if ( typeof owner !== "string" ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "Repo Owner" is not a string.')
      return {state: false};
    }
    if ( typeof repo !== "string" ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "Repo Name" is not a string.')
      return {state: false};
    }
    if ( isNaN(prNum) ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "PR number" is not a number.')
      return {state: false};
    } else {
      if ( prNum < 0 ){
        inputValidationSpinner.fail('Input Validation Error: Value of "PR number" is a negative number, should be positive.')
        return {state: false};
      }
      if ( !Number.isInteger(prNum) ){
        inputValidationSpinner.fail('Input Validation Error: Value of "PR number" is a decimal number, should be integer.')
        return {state: false};
      }
    }

    inputValidationSpinner.succeed('Inputs valid.');
    return {state: true, owner, repo, prNum};
}

function authenticationValidation():boolean{
  const authValidationSpinner = ora('Authentication validation ...').start();
  // TODO: Validate authentication (choose ONE method)
  // Students must have either:
  //   - ANTHROPIC_API_KEY environment variable, OR
  let authOK: boolean;
  let modelOK: boolean;
  const claudeKey: string|undefined = process.env.ANTHROPIC_API_KEY;
  const aws_key: string|undefined = process.env.AWS_ACCESS_KEY_ID;
  const aws_secretKey: string|undefined = process.env.AWS_SECRET_ACCESS_KEY;
  const aws_region: string|undefined = process.env.AWS_REGION;
  
  if (claudeKey !== undefined && (aws_key !== undefined && aws_secretKey !== undefined && aws_region !== undefined)) {
    authValidationSpinner.fail("Both Anthropic API and AWS Bedrock authentications values are set. Use only one.");
    authOK = false;
  } else if (claudeKey !== undefined && (aws_key === undefined || aws_secretKey === undefined)) {        
    authValidationSpinner.info("🔐 Using Anthropic API authentication");
    authOK = true;
  } else if (claudeKey === undefined && (aws_key !== undefined && aws_secretKey !== undefined)) {
    if (aws_region === undefined) {
      authValidationSpinner.fail("Using AWS Bedrock authentication. But AWS region is not set.");
      authOK = false;
    } else {
      authValidationSpinner.info("🔐 Using AWS Bedrock authentication");
      authOK = true;
    }
  } else if (claudeKey === undefined && (aws_key === undefined || aws_secretKey === undefined)) {
    authValidationSpinner.fail("No authentication keys set.");
    authOK = false;
  } else {
    console.info({claudeKey, aws_key, aws_secretKey, aws_region});
    authValidationSpinner.fail("Unknown state.");
    authOK = false;
  }

  // Validate ANTHROPIC_MODEL environment variable - For Anthropic API: claude-sonnet-5
  const claudeModel = process.env.ANTHROPIC_MODEL;
  if (claudeModel && claudeModel.split('-')[1] === "sonnet") {
    authValidationSpinner.info(`Orchestrators model - ${claudeModel}`);
    modelOK = true;
  } else {        
    authValidationSpinner.fail("Authentication Error: Claude model is not set to sonnet.");
    modelOK = false;
  }

  // Check if GitHub token is set; it is optional;
  const gitKey = process.env.GITHUB_TOKEN;
  if (gitKey === undefined) {
    authValidationSpinner.info("GitHub Token is NOT set.");
  } else {
    authValidationSpinner.info("GitHub Token is set.");
  }

  
  return (authOK && modelOK);
}

/**
 * Main entry point for the Claude Multi-Agent Code Review System
 * Usage: npm run dev <owner> <repo> <pr-number>
 */
async function main() {
  const [raw_owner, raw_repo, raw_prStr] = process.argv.slice(2);
  console.info("------------");

  // Validate inputs
  const inputCheck = inputValidation(raw_owner, raw_repo, raw_prStr);
  if (inputCheck.state === false) { 
    return; //inputs are invalid;
  } else if(inputCheck.owner === undefined || inputCheck.repo === undefined || inputCheck.prNum === undefined ) {
    console.error('Input validation function error.', inputCheck);
    return;
  }
  const {owner, repo, prNum} = inputCheck;

  console.info("------------");

  // Validate authentication env values
  const authCheck = authenticationValidation();
  if (authCheck === false) { 
    return; //authCheck failed;
  }
  
  
  try {
    console.info("------------"); 
    const orchestrator = new CodeReviewOrchestrator({
      maxRetries: 2,
      retryDelayMs: 10000, //10 sec
      estimatedTokens: 1000,
      timeoutMs: 420000 //7 min
    });
    const result: ReviewReport = await orchestrator.reviewPullRequest(owner, repo, prNum);   

    console.info("------------");
    
    const reportName = generateReportName(owner, repo, prNum);
    const reportPath = './reports/'+ reportName;
    const fileWriteLoader = ora('Starting file write ...').start();
    await fs.promises.mkdir(reportPath, { recursive: true }).then(()=>{
      const reports = new ReportGenerator();

      const makeMDfile = new Promise((resolve, reject) => {    
        const report_md: string = reports.generateMarkdownReport(result);    
        writeFile(reportPath+"/report_markdown.md", report_md, 'utf-8', err => {
          if (err) { 
            reject(err);
          } 
          else { 
            console.info("Markdown report written."); 
            resolve('OK');
          }
        });    
      });
      
      const makeHTMLfile = new Promise((resolve, reject) => {    
        const report_html: string = reports.generateHTMLReport(result);        
        writeFile(reportPath+"/report_html.html", report_html, 'utf-8', err => {
          if (err) { 
            reject(err);
          } 
          else { 
            console.info("HTML report written."); 
            resolve('OK');
          }
        });   
      });
      
      const makeJSONfile = new Promise((resolve, reject) => {    
        const report_json: string = reports.generateJSONReport(result);  
        writeFile(reportPath+"/report_json.json", report_json, 'utf-8', err => {
          if (err) { 
            reject(err);
          } 
          else { 
            console.info("JSON report written.");
            resolve('OK');
          }
        });
      });

      return Promise.all([makeMDfile, makeHTMLfile, makeJSONfile]).then((res)=>{
        console.info("You can find the reports at - ", reportPath);    
        console.info("------------");
        fileWriteLoader.succeed('JOB DONE.');
      }).catch((err)=>{
        fileWriteLoader.fail('File Write Error');
        console.error(err);
        return;
      });

    }).catch((err)=>{
      fileWriteLoader.fail('Directory Write Error');
      console.error(err);
      return;
    });


  } catch (error) {
    console.error('General Error: ', error);
    return;
  }

}

main();
