// Hierarchical Mock Data Object
const complexProjectData = {
    projectName: "Alpha Launch",
    leader: {
        name: "Sarah Jenkins"
    },
    tasks: [
        { title: "Configure production servers", status: "Complete" },
        { title: "Review security protocols", status: "In Progress" },
        { title: "Finalise client copy", status: "Delayed" }
    ]
};

// Execute rendering pipeline
const fullyRenderedDom = renderTemplate('dashboard-tpl', complexProjectData);

// Append final output to the live DOM view
document.getElementById('target-container').appendChild(fullyRenderedDom);
