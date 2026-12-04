/**
 * lib/names.ts
 * Common first names (West Bengal and wider India) with gender. Used to make demo students and to
 * suggest a gender when a spreadsheet doesn't give one.
 */
import type { Gender } from "@/types/library";

const split = (s: string) => s.trim().split(/\s+/);

export const MALE_NAMES = split(`Abhijit Arnab Debasish Soumya Subhajit Sayan Rohit Amit Sourav Tanmoy Anirban Suman Sandip Biswajit Ayan Dipanjan Indrajit Pritam Rajib
Sujal Swarup Tushar Uddipta Akash Ankit Arijit Avijit Bikram Debojyoti Gourab Hrithik Joydeep Koushik Mrinmoy Nilanjan Partha Prasenjit Rajdeep Sagnik Santanu
Shubham Somnath Subrata Sudip Supratik Tirthankar Utsab Aniket Rishav Sumit Dibyendu Kaushik Aditya Arka Abir Bappa Chandan Dipankar Goutam Himadri Jayanta
Kunal Madhab Manas Nabarun Naba Pradip Pinaki Pranab Rahul Ritwik Rudra Sabyasachi Saikat Samrat Sanjay Sankha Satyajit Shyam Soham Sudipta Sujit Sukanta
Sumanta Swapan Tamal Tapan Tuhin Ujjal Vivek Rajesh Ravi Suraj Vikash Deepak Manish Pankaj Nitish Ashish Rakesh Sunil Anurag Gaurav Harsh Ishan Karan
Mohit Naveen Piyush Sahil Varun Yash Zubin Imran Arman Farhan Sajid Tapas Dhiman Kaushal Sk Md`).filter((n) => n.length > 2);
export const FEMALE_NAMES = split(`Ananya Priya Sneha Riya Moumita Puja Sayani Tania Debjani Madhumita Shreya Aditi Sanjana Ankita Rima Suchismita Pallabi Swastika Trisha
Nandini Sohini Mousumi Ipsita Jhumpa Rupsa Sharmistha Tithi Payel Sampa Anwesha Barsha Dipika Esha Mahasweta Poulami Rituparna Srijita Sutapa Tanushree Titli
Arpita Aparna Archana Bipasha Chandrima Debolina Dolon Dwaipayani Gargi Hena Indrani Jaya Kakoli Koel Lopamudra Madhurima Mahua Mallika Manisha Mitali Mou
Nabanita Namrata Oindrila Papiya Piyali Pooja Prianka Rakhi Ranjana Rimjhim Rina Rumpa Sagarika Sayantani Shalini Shruti Sima Smita Sonali Soma Sraboni
Sreya Sudeshna Susmita Swagata Swati Tanima Tapasi Tiyasha Trina Uma Urmi Usha Anjali Kavita Komal Meena Neha Nisha Pallavi Rekha Ritu Sakshi Simran
Sunita Tanvi Divya Kriti Aarti Bhavna Jyoti Khushi Mamta Payal Radhika Sonam`).filter((n) => n.length > 2);

export const SURNAMES = split(`Mondal Das Ghosh Banerjee Chatterjee Mukherjee Roy Sen Dey Pal Kundu Mahato Goswami Bhattacharya Chakraborty Saha Karmakar Dutta Sarkar
Bera Maity Majhi Hansda Santra Samanta Pramanik Biswas Bag Ghorai Kar Koner Dhara Pan Basu Ghosal Mitra Nandi Mallick Hazra Dolui Gayen Laha Ray Patra Singha
Kumar Mishra Sharma Chowdhury Bhowmik Dasgupta Sinha Roychowdhury Mandal Pramanick Bauri Murmu Soren Hembram Ojha Pandey Yadav Gupta Jha Prasad Verma Khan
Sheikh Ali Mahapatra Adhikary Acharya Halder Naskar Sardar Tudu Mahata Rana Garai Nayek Shit Kisku`).filter((n) => n.length > 1);

const MALE = new Set(MALE_NAMES.map((n) => n.toLowerCase()));
const FEMALE = new Set(FEMALE_NAMES.map((n) => n.toLowerCase()));

/** Best guess from the first name; ends in -a/-i/-ee leans female for names we don't know. */
export function guessGender(fullName: string): Gender {
  const first = fullName.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (FEMALE.has(first)) return "female";
  if (MALE.has(first)) return "male";
  return /(a|i|ee|ni|ika)$/.test(first) && !/(jit|ndra|sa|ya|ta)$/.test(first) ? "female" : "male";
}

export const parseGender = (v: string | undefined): Gender | null => {
  const s = (v ?? "").trim().toLowerCase();
  if (["m", "male", "boy", "man"].includes(s)) return "male";
  if (["f", "female", "girl", "woman"].includes(s)) return "female";
  return null;
};
