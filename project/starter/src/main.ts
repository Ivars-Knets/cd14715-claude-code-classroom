import * as dotenv from 'dotenv';

import { CodeReviewOrchestrator } from './orchestrator.js';
import { ReportGenerator } from './utils/report-generator.js';
import fs, { writeFile } from 'fs';
import { ReviewReport } from './types/report-types.js';
import ora from 'ora';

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

/**
 * Main entry point for the Claude Multi-Agent Code Review System
 * Usage: npm run dev <owner> <repo> <pr-number>
 */
async function main() {
  const [owner, repo, prStr] = process.argv.slice(2);
  console.log("------------");
  console.log('Inputs : \n  Repo Owner -', owner, '\n  Repository -', repo, '\n  Pull request number -', prStr);
  const inputValidationSpinner = ora('Validation ...').start();

  // Validate command line arguments
    let pr_number :number;
    if ( typeof owner === "undefined" || typeof repo === "undefined" || typeof prStr === "undefined" ) {
      let definedValuesCount = 3;
      typeof owner === "undefined" ? definedValuesCount-- : null;
      typeof repo === "undefined" ? definedValuesCount-- : null;
      typeof prStr === "undefined" ? definedValuesCount-- : null;
      inputValidationSpinner.fail("Input Validation Error: Missing inputs. Expected 3 input values, received "+ definedValuesCount + " input values.");
      return;
    }
    if ( typeof owner !== "string" ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "owner" is not a string.')
      return;
    }
    if ( typeof repo !== "string" ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "repo" is not a string.')
      return;
    }
    if ( isNaN(prStr) ) {
      inputValidationSpinner.fail('Input Validation Error: Value of "prStr" is not a number.')
      return;
    } else {
      pr_number = Number(prStr);
      if ( pr_number < 0 ){
        inputValidationSpinner.fail('Input Validation Error: Value of "prStr" is a negative number, should be positive.')
        return;
      }
      if ( !Number.isInteger(pr_number) ){
        inputValidationSpinner.fail('Input Validation Error: Value of "prStr" is a decimal number, should be integer.')
        return;
      }
    }

    inputValidationSpinner.succeed('Inputs valid.');
    const authValidationSpinner = ora('Authentication validation ...').start();


  // Validate authentication - using Anthropic API:
    const claudeKey = process.env.ANTHROPIC_API_KEY;
    if (claudeKey !== undefined) {
      authValidationSpinner.info("Using Anthropic API authentication.");
    } else {        
      authValidationSpinner.fail("Authentication Error: Anthropic API key is not set.");
      return;
    }

    
  const gitKey = process.env.GITHUB_TOKEN;
  if (gitKey === undefined) {
    authValidationSpinner.fail("Authentication Error: GitHub Token is not set.");
    return;
  }

  // Validate ANTHROPIC_MODEL environment variable - For Anthropic API: claude-sonnet-5
  const claudeModel = process.env.ANTHROPIC_MODEL;
  if (claudeModel && claudeModel.split('-')[1] === "sonnet") {
    authValidationSpinner.info(`Orchestrators model - ${claudeModel}`);
  } else {        
    authValidationSpinner.fail("Authentication Error: Claude model is not set to sonnet.");
    return;
  }

  authValidationSpinner.succeed('Anthropic and GitHub authentication keys/tokens are set.');
  
  try {
    console.log("------------"); 
    const orchestrator = new CodeReviewOrchestrator({
      maxRetries: 3,
      retryDelayMs: 60000,
      estimatedTokens: 1000
    });
    const result: ReviewReport = await orchestrator.reviewPullRequest(owner, repo, pr_number);   

    console.log("------------");
    
    const reportName = generateReportName(owner, repo, pr_number);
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
            console.log("Markdown report written."); 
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
            console.log("HTML report written."); 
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
            console.log("JSON report written.");
            resolve('OK');
          }
        });
      });

      return Promise.all([makeMDfile, makeHTMLfile, makeJSONfile]).then((res)=>{
        console.log("You can find the reports at - ", reportPath);    
        console.log("------------");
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
